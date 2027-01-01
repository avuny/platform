import { describe, expect, it } from "vitest";
import { hashPassword } from "./crypto/password.js";
import { hashRefreshToken } from "./crypto/tokens.js";
import { AuthErrorCode, authErrorHttpStatus } from "./errors.js";
import { classifyIdentifier, validatePassword } from "./rules.js";
import { createAuthService } from "./service.js";
import { createMemoryAuthStore } from "./testing.js";

const keys = {
  identifierHmacKey: "test-hmac-key",
  keyVersion: 1,
  accessTokenKey: "test-signing-key",
  accessTokenKid: "k1",
};

async function setup() {
  const mem = createMemoryAuthStore();
  const passwordHash = await hashPassword("correct-horse-9");
  const identity = mem.seedIdentity({
    identifier: {
      type: "email", valueNormalised: "user@example.com",
      isPrimary: true, verifiedAt: new Date(),
    },
    passwordHash,
  });
  const service = createAuthService({ store: mem.store, keys });
  return { mem, identity, service };
}
const signIn = (service: Awaited<ReturnType<typeof setup>>["service"], password = "correct-horse-9", identifier = "user@example.com") =>
  service.signIn({ identifier, password, platform: "web", ip: "203.0.113.7", userAgent: "test" });

describe("identifier classification (D-AUTH-06)", () => {
  it("accepts email, phone, managed and plain username at infrastructure level", () => {
    expect(classifyIdentifier("User@Example.com")).toEqual({ type: "email", valueNormalised: "user@example.com" });
    expect(classifyIdentifier("+201012345678")?.type).toBe("phone");
    expect(classifyIdentifier("ahmed@acme")).toEqual({ type: "username", valueNormalised: "ahmed@acme" });
    expect(classifyIdentifier("ahmed_1")?.type).toBe("username");
    expect(classifyIdentifier("  ")).toBeNull();
  });
});

describe("weak password (D-AUTH-05)", () => {
  it("is WEAK_PASSWORD 422, short or over 72 bytes", () => {
    expect(authErrorHttpStatus[AuthErrorCode.WEAK_PASSWORD]).toBe(422);
    expect(validatePassword("short")).toMatchObject({ ok: false, error: "WEAK_PASSWORD" });
    expect(validatePassword("x".repeat(73))).toMatchObject({ ok: false, error: "WEAK_PASSWORD" });
    expect(validatePassword("long-enough-9").ok).toBe(true);
  });
});

describe("sign-in", () => {
  it("signs in, writes books-shape audit, requireAuth passes, sign-out revokes", async () => {
    const { mem, service } = await setup();
    const result = await signIn(service);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(mem.audit).toContainEqual(expect.objectContaining({
      eventType: "auth.sign_in", outcome: "success",
      subjectIdentityId: result.data.identityId, sessionId: result.data.sessionId,
    }));
    expect((await service.requireAuth(result.data.accessToken)).ok).toBe(true);
    await service.signOut({ sessionId: result.data.sessionId, ip: null, userAgent: null });
    expect(await service.requireAuth(result.data.accessToken))
      .toMatchObject({ ok: false, error: "UNAUTHENTICATED" });
    expect(mem.audit).toContainEqual(expect.objectContaining({ eventType: "auth.sign_out", outcome: "success" }));
  });

  it("sign-in moves last_active_at with last_sign_in_at; failure and requireAuth do not (khni N3C, #441)", async () => {
    const mem = createMemoryAuthStore();
    const old = new Date("2026-12-01T00:00:00.000Z");
    const identity = mem.seedIdentity({
      identity: { lastSignInAt: old, lastActiveAt: old },
      identifier: {
        type: "email", valueNormalised: "user@example.com",
        isPrimary: true, verifiedAt: new Date(),
      },
      passwordHash: await hashPassword("correct-horse-9"),
    });
    let clock = new Date("2027-01-01T21:00:00.000Z");
    const service = createAuthService({ store: mem.store, keys, now: () => clock });

    expect((await signIn(service, "wrong-password")).ok).toBe(false);
    expect(await mem.store.getIdentity(identity.id)).toMatchObject({
      lastSignInAt: old, lastActiveAt: old,
    });

    const result = await signIn(service);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(await mem.store.getIdentity(identity.id)).toMatchObject({
      lastSignInAt: clock, lastActiveAt: clock,
    });

    // Ordinary authenticated requests are not activity writes.
    clock = new Date("2027-01-01T22:00:00.000Z");
    expect((await service.requireAuth(result.data.accessToken)).ok).toBe(true);
    expect((await mem.store.getIdentity(identity.id))?.lastActiveAt)
      .toEqual(new Date("2027-01-01T21:00:00.000Z"));
  });

  it("unknown identifier answers like wrong password (dummy verify)", async () => {
    const mem = createMemoryAuthStore();
    const service = createAuthService({ store: mem.store, keys });
    const result = await signIn(service, "whatever-9", "ghost@example.com");
    expect(result).toMatchObject({ ok: false, error: "INVALID_CREDENTIALS" });
    expect(mem.audit.at(-1)).toMatchObject({ metadata: { reason: "not_found" } });
  });

  it("legacy bcrypt hash signs in and rehashes to PBKDF2 (books #1641)", async () => {
    const mem = createMemoryAuthStore();
    // bcryptjs cost-10 hash of "correct-horse-9" (books legacy format)
    const legacy = "$2b$10$DmwWQW5dtaThinu18GQQx.OotQLz287Rm81AnTG4W0aIjC8uSC.oW";
    const identity = mem.seedIdentity({
      identifier: {
        type: "email", valueNormalised: "user@example.com",
        isPrimary: true, verifiedAt: new Date(),
      },
      passwordHash: legacy,
    });
    const service = createAuthService({ store: mem.store, keys });
    expect((await signIn(service)).ok).toBe(true);
    expect(mem.passwordHashOf(identity.id)).toMatch(/^pbkdf2-sha256\$100000\$/);
  });

  it("throttles after 5 failures without hashing the 6th", async () => {
    const { mem, service } = await setup();
    for (let i = 0; i < 5; i++) {
      expect(await signIn(service, "wrong-password")).toMatchObject({ error: "INVALID_CREDENTIALS" });
    }
    expect(await signIn(service, "wrong-password")).toMatchObject({ error: "TOO_MANY_ATTEMPTS" });
    // Books writes no audit row for throttled attempts.
    expect(mem.audit).toHaveLength(5);
  });

  it("good sign-ins do not accumulate against the identifier cap", async () => {
    const { service } = await setup();
    for (let i = 0; i < 8; i++) expect((await signIn(service)).ok).toBe(true);
  });
});

describe("refresh rotation", () => {
  it("rotates, grace-retries a lost response, then reuse revokes + audits", async () => {
    const { mem, service } = await setup();
    const first = await signIn(service);
    if (!first.ok) throw new Error("sign-in failed");
    const rotated = await service.refresh({ refreshToken: first.data.refreshToken, ip: null, userAgent: null });
    expect(rotated.ok).toBe(true);
    if (!rotated.ok) return;
    // Lost response: presenting the used token again retires the
    // replacement and issues another (Q3 grace).
    const grace = await service.refresh({ refreshToken: first.data.refreshToken, ip: null, userAgent: null });
    expect(grace.ok).toBe(true);
    // The retired replacement is now theft evidence.
    const reuse = await service.refresh({ refreshToken: rotated.data.refreshToken, ip: null, userAgent: null });
    expect(reuse).toMatchObject({ ok: false, error: "REFRESH_TOKEN_REUSED" });
    expect(mem.audit).toContainEqual(expect.objectContaining({
      eventType: "auth.refresh_reuse_detected", outcome: "failure",
    }));
    if (grace.ok) {
      expect(await service.requireAuth(grace.data.accessToken))
        .toMatchObject({ ok: false, error: "UNAUTHENTICATED" });
    }
  });
});

describe("suspension (D-AUTH-08)", () => {
  it("revokes sessions, refresh refuses, sign-in reveals only after correct password", async () => {
    const { identity, service } = await setup();
    const first = await signIn(service);
    if (!first.ok) throw new Error("sign-in failed");
    await service.suspendIdentity(identity.id);
    expect(await service.requireAuth(first.data.accessToken))
      .toMatchObject({ ok: false, error: "UNAUTHENTICATED" });
    expect(await service.refresh({ refreshToken: first.data.refreshToken, ip: null, userAgent: null }))
      .toMatchObject({ ok: false });
    expect(await signIn(service, "wrong-password")).toMatchObject({ error: "INVALID_CREDENTIALS" });
    expect(await signIn(service)).toMatchObject({ error: "ACCOUNT_SUSPENDED" });
  });
});

describe("throttle reservations, both counters (plan 4.2)", () => {
  it("counts every attempt against the IP even when the identifier is at cap", async () => {
    const { mem, service } = await setup();
    for (let i = 0; i < 5; i++) {
      expect(await signIn(service, "wrong-password-1")).toMatchObject({
        ok: false, error: "INVALID_CREDENTIALS",
      });
    }
    // Identifier is at cap; the throttled request still counts on the IP.
    expect(await signIn(service, "wrong-password-1")).toMatchObject({
      ok: false, error: "TOO_MANY_ATTEMPTS",
    });
    expect(mem.throttleCounts("identifier")).toEqual([5]);
    expect(mem.throttleCounts("ip")).toEqual([6]);
  });

  it("releases the identifier reservation when the IP is at cap", async () => {
    const { mem, service } = await setup();
    for (let i = 0; i < 20; i++) {
      await service.signIn({
        identifier: `stranger-${i}@example.com`, password: "wrong-password-1",
        platform: "web", ip: "203.0.113.7", userAgent: "test",
      });
    }
    expect(mem.throttleCounts("ip")).toEqual([20]);
    for (let i = 0; i < 5; i++) {
      expect(await service.signIn({
        identifier: "fresh@example.com", password: "wrong-password-1",
        platform: "web", ip: "203.0.113.7", userAgent: "test",
      })).toMatchObject({ ok: false, error: "TOO_MANY_ATTEMPTS" });
    }
    // The five rejected requests each counted once on the identifier,
    // never five times: the IP cap is what rejected them.
    expect(Math.max(...mem.throttleCounts("identifier"))).toBe(1);
    // Same identifier, different address: not throttled.
    expect(await service.signIn({
      identifier: "fresh@example.com", password: "wrong-password-1",
      platform: "web", ip: "198.51.100.9", userAgent: "test",
    })).toMatchObject({ ok: false, error: "INVALID_CREDENTIALS" });
  });
});

describe("rehash ordering (plan 4.3)", () => {
  it("never rehashes over a password reset that landed mid-request", async () => {
    const mem = createMemoryAuthStore();
    const legacyHash = await hashPassword("correct-horse-9");
    const identity = mem.seedIdentity({
      identifier: {
        type: "email", valueNormalised: "user@example.com",
        isPrimary: true, verifiedAt: new Date(),
      },
      passwordHash: "bcrypt$2b$10$legacyhashvalue",
    });
    const resetHash = await hashPassword("reset-password-1");
    const raced = {
      ...mem.store,
      async findIdentifier(...args: Parameters<typeof mem.store.findIdentifier>) {
        const found = await mem.store.findIdentifier(...args);
        // The reset lands after the identity was read, before the session
        // is created: version bumps, the password becomes the new one.
        mem.bumpSecurityVersion(identity.id, resetHash);
        return found;
      },
    };
    const service = createAuthService({ store: raced, keys });
    const result = await service.signIn({
      identifier: "user@example.com", password: "correct-horse-9",
      platform: "web", ip: "203.0.113.7", userAgent: "test",
    });
    expect(result).toMatchObject({ ok: false, error: "INVALID_CREDENTIALS" });
    expect(mem.passwordHashOf(identity.id)).toBe(resetHash);
    expect(mem.passwordHashOf(identity.id)).not.toBe(legacyHash);
  });
});

describe("refresh rotation is conditional (plan 4.3)", () => {
  it("a second rotation of the same token loses and returns null", async () => {
    const { mem, service } = await setup();
    const signedIn = await signIn(service);
    if (!signedIn.ok) throw new Error("sign-in failed");
    const presented = await mem.store.findRefreshToken(
      hashRefreshToken(signedIn.data.refreshToken),
    );
    expect(presented).not.toBeNull();
    const first = await mem.store.rotateRefreshToken({
      presentedId: presented!.id, newTokenHash: "hash-one", now: new Date(),
      expect: "current", idleExpiresAt: new Date(Date.now() + 60_000),
    });
    const second = await mem.store.rotateRefreshToken({
      presentedId: presented!.id, newTokenHash: "hash-two", now: new Date(),
      expect: "current", idleExpiresAt: new Date(Date.now() + 60_000),
    });
    expect(first).not.toBeNull();
    expect(second).toBeNull();
  });

  it("two concurrent refreshes of one token: one wins, the other is reuse", async () => {
    const mem = createMemoryAuthStore();
    const identity = mem.seedIdentity({
      identifier: {
        type: "email", valueNormalised: "user@example.com",
        isPrimary: true, verifiedAt: new Date(),
      },
      passwordHash: await hashPassword("correct-horse-9"),
    });
    // Both refreshes read the same current token before either rotates:
    // the unlocked read the drizzle adapter must close with a row lock.
    let waiting: Array<() => void> = [];
    const racy = {
      ...mem.store,
      async findRefreshToken(tokenHash: string) {
        const found = await mem.store.findRefreshToken(tokenHash);
        await new Promise<void>((resolve) => {
          waiting.push(resolve);
          if (waiting.length === 2) {
            const all = waiting;
            waiting = [];
            for (const release of all) release();
          }
        });
        return found;
      },
    };
    const service = createAuthService({ store: racy, keys });
    const signedIn = await service.signIn({
      identifier: "user@example.com", password: "correct-horse-9",
      platform: "web", ip: "203.0.113.7", userAgent: "test",
    });
    if (!signedIn.ok) throw new Error("sign-in failed");
    const call = () => service.refresh({
      refreshToken: signedIn.data.refreshToken, ip: "203.0.113.7",
      userAgent: "test",
    });
    const [a, b] = await Promise.all([call(), call()]);
    const outcomes = [a, b].map((r) => (r.ok ? "ok" : r.error));
    expect(outcomes.filter((o) => o === "ok")).toHaveLength(1);
    expect(outcomes.filter((o) => o === "REFRESH_TOKEN_REUSED")).toHaveLength(1);
    const session = await mem.store.getSession(signedIn.data.sessionId);
    expect(session?.revokedAt).not.toBeNull();
    expect(mem.audit.some((e) => e.eventType === "auth.refresh_reuse_detected")).toBe(true);
    expect(identity.status).toBe("active");
  });
});
