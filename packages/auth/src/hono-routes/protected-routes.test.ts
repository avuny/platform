import { describe, expect, it } from "vitest";
import { hashPassword } from "../crypto/password.js";
import { createAccountRoutes, createAuthRoutes } from "../hono.js";
import { createIdentifierService } from "../identifiers/service.js";
import { createIssuanceService } from "../issuance/service.js";
import { createOtpService } from "../otp/service.js";
import { createMemoryDelivery, createMemoryOtpStore } from "../otp/testing.js";
import { createResetService } from "../reset/service.js";
import { createAuthService } from "../service.js";
import { createMemoryAuthStore } from "../testing.js";

// #424: the middleware pair on the protected routes, at the HTTP surface.
// The declared pair is [originGuard, requireAuth] per #424; no 403/401
// precedence approval is claimed for that order (khni #420 8309182237). Every
// protected route refuses without a bearer, and sign-out keeps its
// cookie-only fallback through the optional-auth form.

const keys = {
  otpSecret: "test-otp-secret",
  proofSecret: "test-proof-secret",
  proofKid: "p1",
  identifierHmacKey: "test-hmac-key",
  keyVersion: 1,
  accessTokenKey: "test-signing-key",
  accessTokenKid: "k1",
};

const identifier = "protected-routes@example.com";
const password = "correct-horse-9";
const origin = "https://erp.example.com";

async function setup() {
  const otpMem = createMemoryOtpStore();
  const mem = createMemoryAuthStore({ challenges: otpMem.challenges });
  mem.seedIdentity({
    identifier: {
      type: "email", valueNormalised: identifier, isPrimary: true, verifiedAt: new Date(),
    },
    passwordHash: await hashPassword(password),
  });
  const service = createAuthService({ store: mem.store, keys });
  const app = createAuthRoutes(service, { allowedOrigins: [origin] });
  // Identifiers and re-auth mount on the account family, not the sign-in
  // family, so the no-bearer sweep needs both apps or those routes 404.
  const otp = createOtpService({ store: otpMem.store, keys });
  const accountApp = createAccountRoutes(
    service,
    createResetService({ store: mem.store, keys }),
    createIdentifierService({ store: mem.store, keys }),
    createIssuanceService({
      otp, store: mem.store, delivery: createMemoryDelivery().delivery,
      schedule: () => {},
    }),
    { allowedOrigins: [origin] },
  );
  return { mem, service, app, accountApp };
}

type App = Awaited<ReturnType<typeof setup>>["app"];

async function signIn(app: App) {
  const res = await app.request("/auth/sign-in", {
    method: "POST",
    headers: { "content-type": "application/json", origin },
    body: JSON.stringify({ identifier, password }),
  });
  expect(res.status).toBe(200);
  return {
    body: (await res.json()) as { accessToken: string; sessionId: string },
    cookie: res.headers.get("set-cookie") ?? "",
  };
}

describe("protected route middleware (#424)", () => {
  it("refuses every protected route without a bearer", async () => {
    const { app, accountApp } = await setup();
    const attempts: Array<[string, RequestInit]> = [
      ["/auth/sessions", { headers: { origin } }],
      ["/auth/sessions/some-session", { method: "DELETE", headers: { origin } }],
      ["/auth/sessions/sign-out-all", { method: "POST", headers: { origin } }],
      ["/auth/sign-out", { method: "POST", headers: { origin } }],
      ["/auth/password", { method: "PATCH", headers: { origin, "content-type": "application/json" }, body: "{}" }],
    ];
    const accountAttempts: Array<[string, RequestInit]> = [
      ["/auth/identifiers", { method: "POST", headers: { origin, "content-type": "application/json" }, body: "{}" }],
      ["/auth/identifiers/some-identifier", { method: "DELETE", headers: { origin } }],
      ["/auth/re-auth", { method: "POST", headers: { origin, "content-type": "application/json" }, body: "{}" }],
    ];
    for (const [path, init] of attempts) {
      const res = await app.request(path, init);
      expect(res.status, path).toBe(401);
      expect(((await res.json()) as { error: string }).error).toBe(
        "UNAUTHENTICATED",
      );
    }
    for (const [path, init] of accountAttempts) {
      const res = await accountApp.request(path, init);
      expect(res.status, path).toBe(401);
      expect(((await res.json()) as { error: string }).error).toBe(
        "UNAUTHENTICATED",
      );
    }
  });

  it("refuses a foreign Origin for an authenticated caller, list included", async () => {
    const { app } = await setup();
    const { body } = await signIn(app);
    // Authenticated, so this pins no 403/401 precedence (D-AUTH-13 is a
    // separate decision, khni #420 8309182237): the foreign Origin is
    // refused 403, and the session list - the one protected route with
    // no Origin check before #424 - is inside the pair now.
    const res = await app.request("/auth/sessions", {
      headers: {
        origin: "https://evil.example.com",
        authorization: `Bearer ${body.accessToken}`,
      },
    });
    expect(res.status).toBe(403);
    expect(((await res.json()) as { error: string }).error).toBe(
      "INVALID_CREDENTIALS",
    );
  });

  it("signs out on the refresh cookie alone when the bearer is gone", async () => {
    const { app } = await setup();
    const { body, cookie } = await signIn(app);
    const res = await app.request("/auth/sign-out", {
      method: "POST",
      headers: { origin, cookie },
    });
    expect(res.status).toBe(200);
    // The session the cookie identified is ended, not just the cookie.
    const listed = await app.request("/auth/sessions", {
      headers: { origin, authorization: `Bearer ${body.accessToken}` },
    });
    expect(listed.status).toBe(401);
  });
});
