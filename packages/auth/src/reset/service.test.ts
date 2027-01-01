import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "../crypto/password.js";
import { createOtpService, type OtpKeys } from "../otp/service.js";
import { createMemoryOtpStore } from "../otp/testing.js";
import { createAuthService } from "../service.js";
import { createMemoryAuthStore } from "../testing.js";
import { AuthErrorCode } from "../errors.js";
import { createResetService, type ResetKeys } from "./service.js";

// S3 criterion 1, the reset half: "reset revokes all". The transaction is
// proved against Postgres in the drizzle race suite; these cases fix the
// decisions around it - every session dies including the caller's, a weak new
// password is refused before the proof is spent, and a proof that is invalid,
// expired, of the wrong purpose or overtaken by a version change is refused
// without writing anything.
//
// They run against the in-memory store, not the routes: the route file imports
// the workspace `@avuny/hono` package, which only resolves after a build.

const keys: ResetKeys & OtpKeys = {
  otpSecret: "test-otp-secret",
  keyVersion: 1,
  proofSecret: "test-proof-secret",
  proofKid: "p1",
};

const identifier = "reset@example.com";
const password = "correct-horse-9";
const newPassword = "another-horse-9";
const ip = "203.0.113.9";

async function setup() {
  // One challenge map shared between the OTP store and the auth store, as
  // production shares one database: the reset path spends the proof's
  // challenge, so a twin without that map answers "proof_invalid" for a
  // proof that was never spent (plan 4.4).
  const otpMem = createMemoryOtpStore();
  const mem = createMemoryAuthStore({ challenges: otpMem.challenges });
  mem.seedIdentity({
    identifier: {
      type: "email", valueNormalised: identifier, isPrimary: true, verifiedAt: new Date(),
    },
    passwordHash: await hashPassword(password),
  });
  const clock = { at: new Date("2026-12-29T19:00:00Z") };
  const now = () => clock.at;
  const otp = createOtpService({ store: otpMem.store, keys, now });
  const reset = createResetService({ store: mem.store, keys, now });
  const auth = createAuthService({
    store: mem.store,
    keys: {
      identifierHmacKey: "test-hmac-key", keyVersion: 1,
      accessTokenKey: "test-signing-key", accessTokenKid: "k1",
    },
    now,
  });

  async function proofFor(
    value = identifier,
    purpose: "FORGET_PASSWORD" | "SIGN_UP" = "FORGET_PASSWORD",
  ) {
    const issued = await otp.issue({ purpose, identifier: value, ip, userAgent: "test" });
    if (!issued.ok) throw new Error(issued.error);
    const verified = await otp.verify({
      challengeId: issued.data.challengeId, code: issued.data.code, ip, userAgent: "test",
    });
    if (!verified.ok) throw new Error(verified.error);
    return verified.data.verificationToken;
  }

  return { mem, clock, reset, auth, proofFor };
}

async function signIn(auth: Awaited<ReturnType<typeof setup>>["auth"]) {
  const result = await auth.signIn({ identifier, password, platform: "web", ip: null, userAgent: null });
  if (!result.ok) throw new Error(`sign-in failed: ${result.error}`);
  return result.data;
}

describe("reset password (S3 criterion 1, reset revokes all)", () => {
  it("sets the new password and revokes every session, including the caller's", async () => {
    const { reset, auth, proofFor } = await setup();
    await signIn(auth);
    await signIn(auth);

    const result = await reset.resetPassword({
      verificationToken: await proofFor(), identifier, newPassword, ip, userAgent: "test",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.revoked).toBe(2);

    const old = await auth.signIn({ identifier, password, platform: "web", ip: null, userAgent: null });
    expect(old.ok).toBe(false);
    const fresh = await auth.signIn({
      identifier, password: newPassword, platform: "web", ip: null, userAgent: null,
    });
    expect(fresh.ok).toBe(true);
  });

  it("refuses a weak new password before the proof is spent, and the same proof then works", async () => {
    const { reset, proofFor } = await setup();
    const token = await proofFor();

    const weak = await reset.resetPassword({
      verificationToken: token, identifier, newPassword: "short", ip, userAgent: "test",
    });
    expect(weak.ok).toBe(false);
    if (weak.ok) return;
    expect(weak.error).toBe("WEAK_PASSWORD");

    const strong = await reset.resetPassword({
      verificationToken: token, identifier, newPassword, ip, userAgent: "test",
    });
    expect(strong.ok).toBe(true);
  });

  it("refuses a proof minted for one identifier when it is spent on another", async () => {
    // The crossing case the reviewer found: a FORGET_PASSWORD proof is a claim
    // about ONE identifier. If the reset redeems it for whatever identifier the
    // request names, then a proof the attacker can mint for their own address
    // resets any account whose address they know.
    const { mem, reset, proofFor } = await setup();
    const attacker = "attacker@example.com";
    const victim = "victim@example.com";
    const victimPassword = "victim-horse-9";
    mem.seedIdentity({
      identifier: { type: "email", valueNormalised: attacker, isPrimary: true, verifiedAt: new Date() },
      passwordHash: await hashPassword("attacker-horse-9"),
    });
    mem.seedIdentity({
      identifier: { type: "email", valueNormalised: victim, isPrimary: true, verifiedAt: new Date() },
      passwordHash: await hashPassword(victimPassword),
    });

    const attackerProof = await proofFor(attacker);
    const res = await reset.resetPassword({
      verificationToken: attackerProof,
      identifier: victim,
      newPassword: "attacker-chosen-9",
      ip,
      userAgent: "test",
    });

    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toBe(AuthErrorCode.VERIFICATION_TOKEN_INVALID);
    // And nothing was written: the victim's own password still works. The hash
    // lives on the credential, not on the identity row, so it is read through
    // the store the same way the service reads it.
    const found = await mem.store.findIdentifier("email", victim);
    expect(found).not.toBeNull();
    const victimHash = mem.passwordHashOf(found!.identity.id);
    expect(victimHash).not.toBeNull();
    expect(await verifyPassword(victimPassword, victimHash!)).toBe(true);
  });

  it("refuses a token that is not a proof at all", async () => {
    const { reset } = await setup();
    const result = await reset.resetPassword({
      verificationToken: "not-a-proof", identifier, newPassword, ip, userAgent: "test",
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe("VERIFICATION_TOKEN_INVALID");
  });

  it("refuses a proof issued for another purpose", async () => {
    const { reset, proofFor } = await setup();
    const signUpProof = await proofFor(identifier, "SIGN_UP");
    const result = await reset.resetPassword({
      verificationToken: signUpProof, identifier, newPassword, ip, userAgent: "test",
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe("VERIFICATION_TOKEN_INVALID");
  });

  it("refuses an expired proof and leaves the password alone", async () => {
    const { reset, auth, clock, proofFor } = await setup();
    const token = await proofFor();
    clock.at = new Date(clock.at.getTime() + 24 * 60 * 60 * 1000);

    const result = await reset.resetPassword({
      verificationToken: token, identifier, newPassword, ip, userAgent: "test",
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe("VERIFICATION_TOKEN_INVALID");

    const stillOld = await auth.signIn({ identifier, password, platform: "web", ip: null, userAgent: null });
    expect(stillOld.ok).toBe(true);
  });

  it("refuses when the security version moved under the proof, writing nothing", async () => {
    const { mem, reset, proofFor } = await setup();
    const token = await proofFor();
    const found = await mem.store.findIdentifier("email", identifier);
    if (!found) throw new Error("seed identity missing");
    await mem.store.setIdentityStatus(found.identity.id, "suspended", new Date());

    const before = await mem.store.getPasswordHash(found.identity.id);
    const result = await reset.resetPassword({
      verificationToken: token, identifier, newPassword, ip, userAgent: "test",
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe("VERIFICATION_TOKEN_INVALID");

    // Nothing was written: the stored hash is the one the seed set, not a
    // hash of the password the refused reset carried.
    const after = await mem.store.getPasswordHash(found.identity.id);
    expect(after).toBe(before);
    expect(after).not.toBe(await hashPassword(newPassword));
  });
});

// Plan 4.4: "Proofs are single-use, bound to purpose and identifier". Sign-up
// enforces it by passing proof.jti into a conditional consume inside its
// transaction; the reset path does not consume at all, so a retained proof
// resets the same account again inside its TTL. These two cases are the
// failing-first evidence for that finding: they must fail at 126e996 and pass
// once the reset path consumes its proof.
describe("reset proof single use (plan 4.4)", () => {
  it("refuses to spend the same reset proof twice", async () => {
    const { reset, proofFor } = await setup();
    const token = await proofFor();
    const first = await reset.resetPassword({
      verificationToken: token, identifier, newPassword, ip, userAgent: "test",
    });
    expect(first.ok).toBe(true);

    const second = await reset.resetPassword({
      verificationToken: token,
      identifier,
      newPassword: "second-horse-9",
      ip,
      userAgent: "test",
    });
    expect(second.ok).toBe(false);
    if (second.ok) return;
    expect(second.error).toBe(AuthErrorCode.VERIFICATION_TOKEN_INVALID);
  });
});

// Gate 8219804926 finding 2: a FORGET_PASSWORD proof proves control of the
// address it was delivered to, and nothing more. An unverified identifier row
// is exactly the address nobody has shown they own, so redeeming a proof
// minted for it would hand the account to whoever typed it in. The refusal is
// the same answer a forged proof gets, so this is not an oracle, and nothing
// is written.
describe("unverified identifier cannot reset the account (gate 8219804926)", () => {
  it("refuses the proof and leaves the password alone", async () => {
    const { mem, reset, proofFor } = await setup();
    const unverifiedValue = "unverified-reset@example.com";
    mem.seedIdentity({
      identifier: {
        type: "email", valueNormalised: unverifiedValue, isPrimary: true, verifiedAt: null,
      },
      passwordHash: await hashPassword(password),
    });
    const found = await mem.store.findIdentifier("email", unverifiedValue);
    if (!found) throw new Error("seed did not take");
    const before = await mem.store.getPasswordHash(found.identity.id);

    const result = await reset.resetPassword({
      verificationToken: await proofFor(unverifiedValue),
      identifier: unverifiedValue,
      newPassword,
      ip,
      userAgent: "test",
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe(AuthErrorCode.VERIFICATION_TOKEN_INVALID);

    const after = await mem.store.getPasswordHash(found.identity.id);
    expect(after).toBe(before);
    expect(after).not.toBe(await hashPassword(newPassword));
  });
});
