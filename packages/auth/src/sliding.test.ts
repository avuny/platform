import { describe, expect, it } from "vitest";
import { hashPassword } from "./crypto/password.js";
import { createAuthService } from "./service.js";
import { createMemoryAuthStore } from "./testing.js";
import { authPolicy } from "./rules.js";

// 6A: the idle window slides on refresh. Before this, idle_expires_at was
// written once at sign-in and never moved, so a user who refreshed every
// five minutes was still logged out 30 days after signing in - the TTL
// was documented as idle but behaved as absolute.

const keys = {
  identifierHmacKey: "test-hmac-key",
  keyVersion: 1,
  accessTokenKey: "test-signing-key",
  accessTokenKid: "k1",
};

const DAY = 24 * 60 * 60 * 1000;

async function setup() {
  const mem = createMemoryAuthStore();
  const passwordHash = await hashPassword("correct-horse-9");
  mem.seedIdentity({
    identifier: {
      type: "email", valueNormalised: "user@example.com",
      isPrimary: true, verifiedAt: new Date(),
    },
    passwordHash,
  });
  const clock = { at: new Date("2026-12-01T00:00:00Z") };
  const service = createAuthService({ store: mem.store, keys, now: () => clock.at });
  return { mem, service, clock };
}

describe("idle expiry slides on refresh (6A)", () => {
  it("moves the idle expiry forward on each rotation, inside the absolute expiry", async () => {
    const { mem, service, clock } = await setup();
    const signedIn = await service.signIn({
      identifier: "user@example.com", password: "correct-horse-9",
      platform: "web", ip: "203.0.113.7", userAgent: "test",
    });
    if (!signedIn.ok) throw new Error(signedIn.error);
    const sessionId = signedIn.data.sessionId;

    const created = await mem.store.getSession(sessionId);
    expect(created?.idleExpiresAt.toISOString()).toBe(
      new Date(clock.at.getTime() + authPolicy.sessionIdleTtlSeconds * 1000).toISOString(),
    );

    clock.at = new Date(clock.at.getTime() + 10 * DAY);
    const refreshed = await service.refresh({
      refreshToken: signedIn.data.refreshToken, ip: null, userAgent: "test",
    });
    expect(refreshed.ok).toBe(true);

    const slid = await mem.store.getSession(sessionId);
    expect(slid?.idleExpiresAt.toISOString()).toBe(
      new Date(clock.at.getTime() + authPolicy.sessionIdleTtlSeconds * 1000).toISOString(),
    );
  });

  it("keeps a session alive past its original idle deadline when it is used", async () => {
    const { service, clock } = await setup();
    const signedIn = await service.signIn({
      identifier: "user@example.com", password: "correct-horse-9",
      platform: "web", ip: "203.0.113.7", userAgent: "test",
    });
    if (!signedIn.ok) throw new Error(signedIn.error);

    // Past the original idle deadline, but the token was refreshed on the
    // way, so the session is still live. Without sliding this fails with
    // REFRESH_TOKEN_INVALID.
    let token = signedIn.data.refreshToken;
    for (let i = 0; i < 4; i += 1) {
      clock.at = new Date(clock.at.getTime() + 20 * DAY);
      const refreshed = await service.refresh({ refreshToken: token, ip: null, userAgent: "test" });
      expect(refreshed.ok).toBe(true);
      if (!refreshed.ok) return;
      token = refreshed.data.refreshToken;
    }
    expect(clock.at.getTime()).toBeGreaterThan(
      new Date("2026-12-01T00:00:00Z").getTime() + authPolicy.sessionIdleTtlSeconds * 1000,
    );
  });

  it("never moves the idle expiry past the absolute one", async () => {
    const { mem, service, clock } = await setup();
    const signedIn = await service.signIn({
      identifier: "user@example.com", password: "correct-horse-9",
      platform: "web", ip: "203.0.113.7", userAgent: "test",
    });
    if (!signedIn.ok) throw new Error(signedIn.error);
    const sessionId = signedIn.data.sessionId;

    // Keep the session alive to day 80, then refresh once more: the
    // sliding window would run 30 days past the absolute deadline, and
    // the session must stop at the absolute one instead. The refreshes
    // on the way are the point - without sliding, day 80 is already past
    // the idle deadline and this call fails before the clamp is reached.
    let token = signedIn.data.refreshToken;
    for (let day = 20; day <= 80; day += 20) {
      clock.at = new Date(clock.at.getTime() + 20 * DAY);
      const step = await service.refresh({ refreshToken: token, ip: null, userAgent: "test" });
      expect(step.ok).toBe(true);
      if (!step.ok) return;
      token = step.data.refreshToken;
    }
    clock.at = new Date(clock.at.getTime() + 5 * DAY);
    const refreshed = await service.refresh({ refreshToken: token, ip: null, userAgent: "test" });
    expect(refreshed.ok).toBe(true);

    const session = await mem.store.getSession(sessionId);
    expect(session?.idleExpiresAt.getTime()).toBe(session?.absoluteExpiresAt.getTime());
    expect(session?.idleExpiresAt.getTime()).toBeLessThanOrEqual(
      session!.absoluteExpiresAt.getTime(),
    );
  });

  it("still refuses a refresh past the idle expiry, so sliding is not a free extension", async () => {
    const { service, clock } = await setup();
    const signedIn = await service.signIn({
      identifier: "user@example.com", password: "correct-horse-9",
      platform: "web", ip: "203.0.113.7", userAgent: "test",
    });
    if (!signedIn.ok) throw new Error(signedIn.error);

    clock.at = new Date(clock.at.getTime() + 31 * DAY);
    const refreshed = await service.refresh({
      refreshToken: signedIn.data.refreshToken, ip: null, userAgent: "test",
    });
    expect(refreshed).toMatchObject({ ok: false, error: "REFRESH_TOKEN_INVALID" });
  });
});
