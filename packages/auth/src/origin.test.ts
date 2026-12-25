import { describe, expect, it } from "vitest";
import { hashPassword } from "./crypto/password.js";
import { createAuthRoutes } from "./hono.js";
import { createAuthService } from "./service.js";
import { createMemoryAuthStore } from "./testing.js";
import { createSignUpRoutes } from "./signup/routes.js";
import { createSignUpService } from "./signup/service.js";
import { createMemorySignUpStore } from "./signup/testing.js";

// 6A: the Origin check is closed by default. It used to return "not
// refused" whenever no allowlist was configured, so a deployment that
// forgot ALLOWED_ORIGINS accepted a cookie-setting write from any origin.
// "Nobody configured the list" has to mean refuse, not allow.

const keys = {
  identifierHmacKey: "test-hmac-key",
  keyVersion: 1,
  accessTokenKey: "test-signing-key",
  accessTokenKid: "k1",
};

const identifier = "origin@example.com";
const password = "correct-horse-9";
const body = JSON.stringify({ identifier, password });

async function signInApp(options: Parameters<typeof createAuthRoutes>[1]) {
  const mem = createMemoryAuthStore();
  mem.seedIdentity({
    identifier: { type: "email", valueNormalised: identifier, isPrimary: true, verifiedAt: new Date() },
    passwordHash: await hashPassword(password),
  });
  const service = createAuthService({ store: mem.store, keys, now: () => new Date("2026-12-25T10:00:00Z") });
  return createAuthRoutes(service, options);
}

const post = (origin?: string) => ({
  method: "POST",
  headers: {
    "content-type": "application/json",
    ...(origin ? { origin } : {}),
  },
  body,
});

describe("Origin check is fail-closed (6A)", () => {
  it("refuses an Origin-bearing request when no allowlist is configured", async () => {
    const app = await signInApp({});
    const res = await app.request("/auth/sign-in", post("https://erp.example.com"));
    expect(res.status).toBe(403);
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  it("allows the same request when the deployment opts out explicitly", async () => {
    const app = await signInApp({ allowAnyOrigin: true });
    const res = await app.request("/auth/sign-in", post("https://erp.example.com"));
    expect(res.status).toBe(200);
  });

  it("allows a listed Origin and refuses an unlisted one", async () => {
    const app = await signInApp({ allowedOrigins: ["https://erp.example.com"] });
    const allowed = await app.request("/auth/sign-in", post("https://erp.example.com"));
    expect(allowed.status).toBe(200);
    const refused = await app.request("/auth/sign-in", post("https://evil.example.com"));
    expect(refused.status).toBe(403);
  });

  it("lets a configured allowlist win over allowAnyOrigin", async () => {
    // Both set is a configuration mistake, and it resolves in the closed
    // direction: an explicit list is a decision, allowAnyOrigin is the
    // absence of one.
    const app = await signInApp({
      allowAnyOrigin: true, allowedOrigins: ["https://erp.example.com"],
    });
    expect((await app.request("/auth/sign-in", post("https://erp.example.com"))).status).toBe(200);
    expect((await app.request("/auth/sign-in", post("https://evil.example.com"))).status).toBe(403);
  });

  it("does not refuse a request with no Origin header", async () => {
    // A server-to-server or mobile client sends no Origin. The check is
    // about browser requests; refusing these would break every non-web
    // client the moment an allowlist is configured.
    const app = await signInApp({ allowedOrigins: ["https://erp.example.com"] });
    const res = await app.request("/auth/sign-in", post());
    expect(res.status).toBe(200);
  });

  it("applies the same rule to sign-up", async () => {
    const challenges = new Map();
    const signupMem = createMemorySignUpStore({ challenges });
    const service = createSignUpService({
      store: signupMem.store,
      keys: {
        ...keys,
        otpSecret: "test-otp-secret",
        proofSecret: "test-proof-secret",
        proofKid: "p1",
      },
      now: () => new Date("2026-12-25T10:00:00Z"),
    });
    const app = createSignUpRoutes(service, {});
    const res = await app.request("/auth/sign-up", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://erp.example.com" },
      body: JSON.stringify({
        verificationToken: "irrelevant-because-origin-is-checked-first",
        identifier: "new@example.com",
        password,
      }),
    });
    expect(res.status).toBe(403);
  });
});
