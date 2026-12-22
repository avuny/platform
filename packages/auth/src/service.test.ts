import { describe, expect, it } from "vitest";
import { hashPassword } from "./crypto/password.js";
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
