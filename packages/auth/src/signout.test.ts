import { describe, expect, it } from "vitest";
import { hashPassword } from "./crypto/password.js";
import { createAuthRoutes } from "./hono.js";
import { createAuthService } from "./service.js";
import { createMemoryAuthStore } from "./testing.js";

// 6A: sign-out must work after the access token has expired. Before this
// the route required a live bearer token, so fifteen minutes after
// sign-in the client could not sign out: the browser dropped the cookie
// while the session and its refresh token stayed live for the idle TTL.

const keys = {
  identifierHmacKey: "test-hmac-key",
  keyVersion: 1,
  accessTokenKey: "test-signing-key",
  accessTokenKid: "k1",
};

const identifier = "signout@example.com";
const password = "correct-horse-9";

async function setup() {
  const mem = createMemoryAuthStore();
  mem.seedIdentity({
    identifier: { type: "email", valueNormalised: identifier, isPrimary: true, verifiedAt: new Date() },
    passwordHash: await hashPassword(password),
  });
  const clock = { at: new Date("2026-12-25T10:00:00Z") };
  const service = createAuthService({ store: mem.store, keys, now: () => clock.at });
  const app = createAuthRoutes(service, {});
  return { mem, service, app, clock };
}

function refreshCookieOf(res: Response): string {
  const setCookie = res.headers.get("set-cookie") ?? "";
  return setCookie.split(";")[0] as string;
}

async function signIn(app: Awaited<ReturnType<typeof setup>>["app"]) {
  const res = await app.request("/auth/sign-in", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ identifier, password }),
  });
  expect(res.status).toBe(200);
  const body = (await res.json()) as { accessToken: string; sessionId: string };
  return { ...body, cookie: refreshCookieOf(res) };
}

describe("sign-out after the access token expires (6A)", () => {
  it("accepts the refresh cookie as the credential and revokes the session", async () => {
    const { app, service, clock } = await setup();
    const signedIn = await signIn(app);

    // Well past the 15-minute access token: the bearer is worthless.
    clock.at = new Date(clock.at.getTime() + 60 * 60 * 1000);
    const res = await app.request("/auth/sign-out", {
      method: "POST",
      headers: { cookie: signedIn.cookie, authorization: `Bearer ${signedIn.accessToken}` },
    });
    expect(res.status).toBe(200);

    // The session is gone, not just the cookie: the refresh token that
    // was in it no longer mints anything.
    const refreshed = await service.refresh({
      refreshToken: signedIn.cookie.split("=")[1] as string, ip: null, userAgent: "test",
    });
    expect(refreshed).toMatchObject({ ok: false, error: "REFRESH_TOKEN_INVALID" });
  });

  it("still works with a live bearer token", async () => {
    const { app, service } = await setup();
    const signedIn = await signIn(app);
    const res = await app.request("/auth/sign-out", {
      method: "POST",
      headers: { authorization: `Bearer ${signedIn.accessToken}` },
    });
    expect(res.status).toBe(200);
    const auth = await service.requireAuth(signedIn.accessToken);
    expect(auth).toMatchObject({ ok: false, error: "UNAUTHENTICATED" });
  });

  it("refuses when there is no credential at all", async () => {
    const { app } = await setup();
    const res = await app.request("/auth/sign-out", { method: "POST" });
    expect(res.status).toBe(401);
  });

  it("is idempotent for an unknown cookie and reveals nothing", async () => {
    const { app } = await setup();
    const res = await app.request("/auth/sign-out", {
      method: "POST",
      headers: { cookie: "refresh_token=not-a-real-token" },
    });
    expect(res.status).toBe(200);
  });

  it("still refuses an Origin outside the allowlist before touching the session", async () => {
    const { app: unrestricted, mem } = await setup();
    const signedIn = await signIn(unrestricted);
    const restricted = createAuthRoutes(
      createAuthService({ store: mem.store, keys }),
      { allowedOrigins: ["https://erp.example.com"] },
    );
    const res = await restricted.request("/auth/sign-out", {
      method: "POST",
      headers: { cookie: signedIn.cookie, origin: "https://evil.example.com" },
    });
    expect(res.status).toBe(403);
  });
});
