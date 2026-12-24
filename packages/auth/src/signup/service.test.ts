import { describe, expect, it } from "vitest";
import { identifierBinding } from "../binding.js";
import { sessionTokensSchema } from "../contracts.js";
import { signProof } from "../crypto/otp.js";
import { createOtpService, type OtpKeys } from "../otp/service.js";
import { createMemoryOtpStore } from "../otp/testing.js";
import { createSignUpService, type SignUpKeys } from "./service.js";
import { createMemorySignUpStore } from "./testing.js";

// One key set for both services, as a composition root would wire it.
const keys: OtpKeys & SignUpKeys = {
  otpSecret: "test-otp-secret", keyVersion: 1,
  proofSecret: "test-proof-secret", proofKid: "p1",
  accessTokenKey: "test-access-token-key",
  accessTokenKid: "a1",
};

const ip = "203.0.113.7";
const userAgent = "test";

function setup() {
  const otpMem = createMemoryOtpStore();
  // One database in production: the redeem reads the OTP store's rows.
  const signup = createMemorySignUpStore({ challenges: otpMem.challenges });
  const clock = { at: new Date("2026-12-24T10:00:00Z") };
  const now = () => clock.at;
  const otp = createOtpService({ store: otpMem.store, keys, now });
  const service = createSignUpService({ store: signup.store, keys, now });
  const identifier = "NewUser@Example.com";
  const binding = identifierBinding(keys.otpSecret, "SIGN_UP", identifier);

  /** Mint a proof the way production does: issue, verify, take the token. */
  async function proofViaOtpService(
    overrides: { identifier?: string; purpose?: "SIGN_UP" | "FORGET_PASSWORD" } = {},
  ) {
    const destination = overrides.identifier ?? identifier;
    const purpose = overrides.purpose ?? "SIGN_UP";
    const issued = await otp.issue({ purpose, identifier: destination, ip, userAgent });
    if (!issued.ok) throw new Error(`issue failed: ${issued.error}`);
    const verified = await otp.verify({
      challengeId: issued.data.challengeId, code: issued.data.code, ip, userAgent,
    });
    if (!verified.ok) throw new Error(`verify failed: ${verified.error}`);
    return { token: verified.data.verificationToken, challengeId: issued.data.challengeId };
  }

  return { signup, otp, service, clock, identifier, binding, proofViaOtpService };
}

const base = { password: "correct-horse-9", platform: "web" as const, ip, userAgent };

describe("sign-up redeems a proof the OTP service actually issued", () => {
  it("creates identity, identifier, credential and session, and writes auth.sign_up once", async () => {
    const { signup, service, identifier, proofViaOtpService } = setup();
    const { token, challengeId } = await proofViaOtpService();
    const result = await service.signUp({ verificationToken: token, identifier, ...base });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.refreshToken).toEqual(expect.any(String));
    expect(signup.identifierOwner("newuser@example.com")).toBe(result.data.identityId);
    expect(signup.passwordHashOf(result.data.identityId)).toMatch(/^pbkdf2-sha256\$100000\$/);
    expect(signup.sessions.get(result.data.sessionId)?.identityId).toBe(result.data.identityId);
    const rows = signup.audit.filter((e) => e.eventType === "auth.sign_up");
    expect(rows).toHaveLength(1);
    expect(rows[0].outcome).toBe("success");
    expect(rows[0].metadata).toMatchObject({ identifierType: "email" });
    expect(signup.isProofConsumed(challengeId)).toBe(true);
  });

  it("returns the same token shape sign-in returns", async () => {
    const { service, identifier, proofViaOtpService } = setup();
    const { token } = await proofViaOtpService();
    const result = await service.signUp({ verificationToken: token, identifier, ...base });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // The contract a client validates against, not a hand-written shape.
    const parsed = sessionTokensSchema.parse(result.data);
    expect(parsed.identityId).toBe(result.data.identityId);
    expect(parsed.accessToken.split(".")).toHaveLength(3);
    expect(Date.parse(parsed.accessTokenExpiresAt)).toBeGreaterThan(Date.now());
    expect(parsed.refreshToken).toBe(result.data.refreshToken);
  });

  it("refuses a proof issued for another destination", async () => {
    const { signup, service, identifier, proofViaOtpService } = setup();
    const { token } = await proofViaOtpService({ identifier: "other@example.com" });
    const result = await service.signUp({ verificationToken: token, identifier, ...base });
    expect(result).toMatchObject({ ok: false, error: "VERIFICATION_TOKEN_INVALID" });
    expect(signup.audit).toHaveLength(0);
  });

  it("refuses a proof issued for another purpose", async () => {
    const { service, identifier, proofViaOtpService } = setup();
    const { token } = await proofViaOtpService({ purpose: "FORGET_PASSWORD" });
    expect(await service.signUp({ verificationToken: token, identifier, ...base }))
      .toMatchObject({ ok: false, error: "VERIFICATION_TOKEN_INVALID" });
  });
});

describe("D-AUTH-05 ordering: the password is validated before the proof is spent", () => {
  it("returns WEAK_PASSWORD and leaves the proof usable", async () => {
    const { signup, service, identifier, proofViaOtpService } = setup();
    const { token, challengeId } = await proofViaOtpService();
    const weak = await service.signUp({
      verificationToken: token, identifier, ...base, password: "short",
    });
    expect(weak).toMatchObject({ ok: false, error: "WEAK_PASSWORD" });
    expect(signup.isProofConsumed(challengeId)).toBe(false);
    // The same proof still works with a valid password.
    expect((await service.signUp({ verificationToken: token, identifier, ...base })).ok).toBe(true);
  });
});

describe("proof validity, single use and duplicates", () => {
  it("refuses an expired proof", async () => {
    const { service, clock, identifier, proofViaOtpService } = setup();
    const { token } = await proofViaOtpService();
    clock.at = new Date(clock.at.getTime() + 16 * 60_000);
    expect(await service.signUp({ verificationToken: token, identifier, ...base }))
      .toMatchObject({ ok: false, error: "VERIFICATION_TOKEN_INVALID" });
  });

  it("redeems after the code's TTL while the proof is still alive", async () => {
    // The row's expiresAt is the 10-minute code TTL; the proof is good
    // for 15. A user who verifies late still holds a live proof, so the
    // redeem must not read the row's expiry.
    const { service, clock, identifier, proofViaOtpService } = setup();
    const { token } = await proofViaOtpService();
    clock.at = new Date(clock.at.getTime() + 11 * 60_000);
    expect((await service.signUp({ verificationToken: token, identifier, ...base })).ok).toBe(true);
  });

  it("refuses a well-formed proof the OTP service never verified", async () => {
    const { service, identifier, binding } = setup();
    const forged = signProof(
      keys.proofSecret, keys.proofKid,
      { jti: "challenge-unverified", purpose: "SIGN_UP", identifier: binding },
      900, new Date("2026-12-24T10:00:00Z"),
    ).token;
    expect(await service.signUp({ verificationToken: forged, identifier, ...base }))
      .toMatchObject({ ok: false, error: "VERIFICATION_TOKEN_INVALID" });
  });

  it("a proof cannot sign up twice", async () => {
    const { service, identifier, proofViaOtpService } = setup();
    const { token } = await proofViaOtpService();
    expect((await service.signUp({ verificationToken: token, identifier, ...base })).ok).toBe(true);
    expect(await service.signUp({ verificationToken: token, identifier, ...base }))
      .toMatchObject({ ok: false, error: "VERIFICATION_TOKEN_INVALID" });
  });

  it("a duplicate identifier is a typed result: the proof is spent, the account is not created twice", async () => {
    const { signup, service, clock, identifier, proofViaOtpService } = setup();
    const first = await proofViaOtpService();
    expect((await service.signUp({
      verificationToken: first.token, identifier, ...base,
    })).ok).toBe(true);

    // Past the resend cooldown, so the second attempt is a real send.
    clock.at = new Date(clock.at.getTime() + 61_000);
    const second = await proofViaOtpService();
    const result = await service.signUp({
      verificationToken: second.token, identifier, ...base,
    });
    expect(result).toMatchObject({ ok: false, error: "INVALID_CREDENTIALS" });
    expect(signup.isProofConsumed(second.challengeId)).toBe(true);
    expect(signup.identities.size).toBe(1);
    const rows = signup.audit.filter((e) => e.eventType === "auth.sign_up");
    expect(rows.filter((r) => r.outcome === "success")).toHaveLength(1);
    expect(rows.filter((r) => r.outcome === "failure")[0]?.metadata)
      .toMatchObject({ reason: "duplicate" });
  });
});
