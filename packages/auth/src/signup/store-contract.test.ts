import { describe, expect, it } from "vitest";
import { hashPassword } from "../crypto/password.js";
import { createAuthService } from "../service.js";
import { createMemoryAuthStore } from "../testing.js";
import type {
  IdentifierRecord, Identity, RefreshTokenRecord, SessionRecord,
} from "../types.js";
import { createOtpService } from "../otp/service.js";
import { createMemoryOtpStore } from "../otp/testing.js";
import { createSignUpService } from "./service.js";
import { createMemorySignUpStore } from "./testing.js";

// Two properties of the in-memory sign-up harness that tests elsewhere
// rely on. Both are contract properties, not implementation details:
// if either is wrong, every suite built on the harness asserts the wrong
// thing about production.
const keys = {
  identifierHmacKey: "test-identifier-key",
  keyVersion: 1,
  accessTokenKey: "test-access-token-key",
  accessTokenKid: "a1",
  otpSecret: "test-otp-secret",
  proofSecret: "test-proof-secret",
  proofKid: "p1",
} as const;

const ip = "203.0.113.7";
const password = "correct-horse-9";

async function mintProof(
  otp: ReturnType<typeof createOtpService>,
  identifier: string,
  clock: { at: Date },
) {
  const issued = await otp.issue({ purpose: "SIGN_UP", identifier, ip, userAgent: "test" });
  if (!issued.ok) throw new Error(issued.error);
  const verified = await otp.verify({
    challengeId: issued.data.challengeId, code: issued.data.code, ip, userAgent: "test",
  });
  if (!verified.ok) throw new Error(verified.error);
  clock.at = new Date(clock.at.getTime() + 61_000); // past the resend cooldown
  return verified.data.verificationToken;
}

describe("the memory sign-up store decides duplicates the way Postgres does", () => {
  it("allows the same normalised value under a different identifier type", async () => {
    // The real unique index is (type, value_normalised). A harness that
    // compared the value alone would refuse this and every duplicate
    // test written against it would assert something production does not do.
    const otpMem = createMemoryOtpStore();
    const mem = createMemorySignUpStore({ challenges: otpMem.challenges });
    const now = new Date("2026-12-24T10:00:00Z");
    const base = {
      passwordHash: await hashPassword(password),
      platform: "web" as const,
      idleExpiresAt: new Date(now.getTime() + 60_000),
      absoluteExpiresAt: new Date(now.getTime() + 120_000),
      // Distinct per redeem below: Postgres' unique index on the
      // refresh-token hash would reject a reuse, so the fixtures must
      // not rely on the memory store accepting one.
      refreshTokenHash: "hash-email",
      ip,
      userAgent: "test",
      now,
    };
    const audit = { keyVersion: 1, requestId: null, metadata: {} };

    const emailProof = "challenge-email";
    const usernameProof = "challenge-username";
    otpMem.challenges.set(emailProof, {
      id: emailProof, purpose: "SIGN_UP", identifierHmac: "h-email",
      codeHmac: "c", keyVersion: 1, identityId: null, sessionId: null,
      attempts: 0, maxAttempts: 5, expiresAt: new Date(now.getTime() + 900_000),
      verifiedAt: now, consumedAt: null, createdAt: now,
    });
    otpMem.challenges.set(usernameProof, {
      id: usernameProof, purpose: "SIGN_UP", identifierHmac: "h-username",
      codeHmac: "c", keyVersion: 1, identityId: null, sessionId: null,
      attempts: 0, maxAttempts: 5, expiresAt: new Date(now.getTime() + 900_000),
      verifiedAt: now, consumedAt: null, createdAt: now,
    });

    const first = await mem.store.redeemSignUp({
      proof: { challengeId: emailProof, purpose: "SIGN_UP", identifierHmac: "h-email" },
      account: {
        ...base, identifierType: "email", identifierNormalised: "12345",
      },
      audit,
      now,
    });
    expect(first.kind).toBe("created");

    // Same normalised value, different type: Postgres' unique index on
    // (type, value_normalised) permits it, so the harness must too.
    const second = await mem.store.redeemSignUp({
      proof: { challengeId: usernameProof, purpose: "SIGN_UP", identifierHmac: "h-username" },
      account: {
        ...base, identifierType: "username", identifierNormalised: "12345",
        refreshTokenHash: "hash-username",
      },
      audit,
      now,
    });
    expect(second.kind).toBe("created");

    // And the same pair twice is still a duplicate.
    const third = await mem.store.redeemSignUp({
      proof: { challengeId: usernameProof, purpose: "SIGN_UP", identifierHmac: "h-username" },
      account: { ...base, identifierType: "username", identifierNormalised: "12345" },
      audit,
      now,
    });
    expect(third.kind).toBe("proof_invalid"); // the proof was spent by the second call
  });

  it("rejects a reused refresh-token hash the way the unique index does", async () => {
    // Postgres enforces `auth_refresh_tokens_token_hash_uidx`; the
    // memory double accepting a second redeem with the same hash
    // would let a suite pass on state production cannot reach
    // (issue #361, gate N-01 on PR #357). The drizzle redeem only
    // catches the duplicate-identifier case, so a hash conflict
    // throws and rolls the whole transaction back, consume included.
    const otpMem = createMemoryOtpStore();
    const mem = createMemorySignUpStore({ challenges: otpMem.challenges });
    const now = new Date("2026-12-24T10:00:00Z");
    const base = {
      passwordHash: await hashPassword(password),
      platform: "web" as const,
      idleExpiresAt: new Date(now.getTime() + 60_000),
      absoluteExpiresAt: new Date(now.getTime() + 120_000),
      refreshTokenHash: "hash-shared",
      ip,
      userAgent: "test",
      now,
    };
    const audit = { keyVersion: 1, requestId: null, metadata: {} };
    for (const [id, hmac] of [["challenge-a", "h-a"], ["challenge-b", "h-b"]] as const) {
      otpMem.challenges.set(id, {
        id, purpose: "SIGN_UP", identifierHmac: hmac,
        codeHmac: "c", keyVersion: 1, identityId: null, sessionId: null,
        attempts: 0, maxAttempts: 5, expiresAt: new Date(now.getTime() + 900_000),
        verifiedAt: now, consumedAt: null, createdAt: now,
      });
    }
    const redeem = (challengeId: string, hmac: string, normalised: string, hash: string) =>
      mem.store.redeemSignUp({
        proof: { challengeId, purpose: "SIGN_UP", identifierHmac: hmac },
        account: {
          ...base, identifierType: "email", identifierNormalised: normalised,
          refreshTokenHash: hash,
        },
        audit,
        now,
      });

    const first = await redeem("challenge-a", "h-a", "a@example.com", "hash-shared");
    expect(first.kind).toBe("created");

    // Different identifier, same refresh-token hash: the unique index
    // rejects it, so the double throws instead of creating state
    // Postgres cannot hold.
    await expect(
      redeem("challenge-b", "h-b", "b@example.com", "hash-shared"),
    ).rejects.toThrow("auth_refresh_tokens_token_hash_uidx");

    // Nothing from the rejected redeem survives: no second identity,
    // identifier, session, token or success audit, and the proof is
    // unconsumed because the transaction rolled back.
    expect(mem.identities.size).toBe(1);
    expect(mem.identifiers).toHaveLength(1);
    expect(mem.sessions.size).toBe(1);
    expect(mem.refreshTokens.size).toBe(1);
    expect(mem.audit).toHaveLength(1);
    expect(mem.isProofConsumed("challenge-b")).toBe(false);

    // The same proof with a fresh hash redeems cleanly, which is what
    // a rolled-back transaction leaves possible in Postgres.
    const retry = await redeem("challenge-b", "h-b", "b@example.com", "hash-fresh");
    expect(retry.kind).toBe("created");
    expect(mem.refreshTokens.size).toBe(2);
  });
});

describe("the shared maps are load-bearing, not decoration", () => {
  it("sign-in fails against an auth store that does not share the rows", async () => {
    const clock = { at: new Date("2026-12-24T10:00:00Z") };
    const now = () => clock.at;
    const identifier = "unshared@example.com";

    // Sign-up store with NO shared maps: its rows are its own.
    const otpMem = createMemoryOtpStore();
    const unsharedSignup = createMemorySignUpStore({ challenges: otpMem.challenges });
    const otp = createOtpService({ store: otpMem.store, keys, now });
    const signUp = createSignUpService({ store: unsharedSignup.store, keys, now });
    const authMem = createMemoryAuthStore();
    const auth = createAuthService({ store: authMem.store, keys, now });

    const token = await mintProof(otp, identifier, clock);
    const created = await signUp.signUp({
      verificationToken: token, identifier, password, platform: "web", ip, userAgent: "test",
    });
    expect(created.ok).toBe(true);

    // The auth store never saw those rows, so the credentials do not work.
    const signIn = await auth.signIn({
      identifier, password, platform: "web", ip, userAgent: "test",
    });
    expect(signIn).toMatchObject({ ok: false, error: "INVALID_CREDENTIALS" });

    // Same for the refresh token sign-up minted: without the shared
    // row the auth store has never seen it.
    if (!created.ok) throw new Error("sign-up failed");
    const refreshed = await auth.refresh({
      refreshToken: created.data.refreshToken, ip, userAgent: "test",
    });
    expect(refreshed).toMatchObject({ ok: false, error: "REFRESH_TOKEN_INVALID" });
  });

  it("refresh fails when only the refresh-token rows are unshared", async () => {
    const clock = { at: new Date("2026-12-24T10:00:00Z") };
    const now = () => clock.at;
    const identifier = "refresh-unshared@example.com";

    // Every row shared except refreshTokens: the session and identity
    // are visible to the auth store, so a refresh failure here can
    // only be the missing refresh-token row. The fully-unshared case
    // above cannot isolate that — it would fail on the session too.
    const rows = {
      identities: new Map<string, Identity>(),
      sessions: new Map<string, SessionRecord>(),
      identifiers: [] as IdentifierRecord[],
      passwords: new Map<string, string>(),
    };
    const otpMem = createMemoryOtpStore();
    const signupMem = createMemorySignUpStore({
      challenges: otpMem.challenges, ...rows,
      refreshTokens: new Map<string, RefreshTokenRecord>(),
    });
    const authMem = createMemoryAuthStore(rows);
    const otp = createOtpService({ store: otpMem.store, keys, now });
    const signUp = createSignUpService({ store: signupMem.store, keys, now });
    const auth = createAuthService({ store: authMem.store, keys, now });

    const token = await mintProof(otp, identifier, clock);
    const created = await signUp.signUp({
      verificationToken: token, identifier, password, platform: "web", ip, userAgent: "test",
    });
    expect(created.ok).toBe(true);
    if (!created.ok) throw new Error("sign-up failed");

    // Sign-in works: identifiers, passwords, identities and sessions
    // are all shared. Only the refresh-token row is missing.
    const signIn = await auth.signIn({
      identifier, password, platform: "web", ip, userAgent: "test",
    });
    expect(signIn.ok).toBe(true);

    const refreshed = await auth.refresh({
      refreshToken: created.data.refreshToken, ip, userAgent: "test",
    });
    expect(refreshed).toMatchObject({ ok: false, error: "REFRESH_TOKEN_INVALID" });
  });

  it("sign-in succeeds when the maps are shared, which is what one database means", async () => {
    const clock = { at: new Date("2026-12-24T10:00:00Z") };
    const now = () => clock.at;
    const identifier = "shared@example.com";

    // One set of rows, handed to both stores: the wiring production has
    // by virtue of being one database.
    const rows = {
      identities: new Map<string, Identity>(),
      sessions: new Map<string, SessionRecord>(),
      identifiers: [] as IdentifierRecord[],
      passwords: new Map<string, string>(),
      refreshTokens: new Map<string, RefreshTokenRecord>(),
    };
    const otpMem = createMemoryOtpStore();
    const authMem = createMemoryAuthStore(rows);
    const signupMem = createMemorySignUpStore({ challenges: otpMem.challenges, ...rows });
    const otp = createOtpService({ store: otpMem.store, keys, now });
    const signUp = createSignUpService({ store: signupMem.store, keys, now });
    const auth = createAuthService({ store: authMem.store, keys, now });

    const token = await mintProof(otp, identifier, clock);
    const created = await signUp.signUp({
      verificationToken: token, identifier, password, platform: "web", ip, userAgent: "test",
    });
    expect(created.ok).toBe(true);

    const signIn = await auth.signIn({
      identifier, password, platform: "web", ip, userAgent: "test",
    });
    expect(signIn.ok).toBe(true);

    // Refresh after sign-up: the token sign-up minted rotates against
    // the shared row, same session, a different token back. The
    // drizzle redeem inserts that row in the sign-up transaction;
    // the memory store dropping it left this unprovable (issue #83).
    if (!created.ok) throw new Error("sign-up failed");
    const refreshed = await auth.refresh({
      refreshToken: created.data.refreshToken, ip, userAgent: "test",
    });
    expect(refreshed.ok).toBe(true);
    if (!refreshed.ok) throw new Error("refresh failed");
    expect(refreshed.data.sessionId).toBe(created.data.sessionId);
    expect(refreshed.data.identityId).toBe(created.data.identityId);
    expect(refreshed.data.refreshToken).not.toBe(created.data.refreshToken);
  });
});
