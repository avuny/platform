import { describe, expect, it } from "vitest";
import { signProof } from "../crypto/otp.js";

import { hmacHex } from "../crypto/tokens.js";
import { createSignUpService, type SignUpKeys } from "./service.js";
import { createMemorySignUpStore } from "./testing.js";

const keys: SignUpKeys = {
  otpSecret: "test-otp-secret", keyVersion: 1,
  proofSecret: "test-proof-secret", proofKid: "p1",
};

function setup() {
  const mem = createMemorySignUpStore();
  const clock = { at: new Date("2026-12-24T10:00:00Z") };
  const service = createSignUpService({ store: mem.store, keys, now: () => clock.at });
  const identifier = "NewUser@Example.com";
  const identifierHmac = hmacHex(keys.otpSecret, identifier.toLowerCase());
  const challengeId = "challenge-1";
  const issueProof = (overrides: Partial<{ jti: string; purpose: "SIGN_UP" | "FORGET_PASSWORD"; identifier: string }> = {}) => {
    const payload = {
      jti: challengeId, purpose: "SIGN_UP" as const,
      identifier: identifierHmac, ...overrides,
    };
    return signProof(keys.proofSecret, keys.proofKid, payload, 900, clock.at).token;
  };
  return { mem, service, clock, identifier, identifierHmac, challengeId, issueProof };
}

const base = {
  password: "correct-horse-9",
  platform: "web" as const,
  ip: "203.0.113.7",
  userAgent: "test",
};

describe("sign-up redeems a proof and creates the account", () => {
  it("creates identity, identifier, credential and session, and writes auth.sign_up", async () => {
    const { mem, service, identifier, challengeId, issueProof } = setup();
    mem.markProofVerified(challengeId);
    const result = await service.signUp({
      verificationToken: issueProof(), identifier, ...base,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.refreshToken).toEqual(expect.any(String));
    expect(mem.identifiers.get("newuser@example.com")).toBe(result.data.identityId);
    expect(mem.passwordHashOf(result.data.identityId)).toMatch(/^pbkdf2-sha256\$100000\$/);
    expect(mem.sessions.get(result.data.sessionId)?.identityId).toBe(result.data.identityId);
    const audit = mem.audit.find((e) => e.eventType === "auth.sign_up");
    expect(audit?.outcome).toBe("success");
    expect(audit?.metadata).toMatchObject({ identifierType: "email" });
    expect(mem.isProofConsumed(challengeId)).toBe(true);
  });
});

describe("D-AUTH-05 ordering: the password is validated before the proof is spent", () => {
  it("returns WEAK_PASSWORD and leaves the proof usable", async () => {
    const { mem, service, identifier, challengeId, issueProof } = setup();
    mem.markProofVerified(challengeId);
    const weak = await service.signUp({
      verificationToken: issueProof(), identifier, ...base, password: "short",
    });
    expect(weak).toMatchObject({ ok: false, error: "WEAK_PASSWORD" });
    expect(mem.isProofConsumed(challengeId)).toBe(false);
    // The same proof still works with a valid password.
    const good = await service.signUp({ verificationToken: issueProof(), identifier, ...base });
    expect(good.ok).toBe(true);
  });
});

describe("the proof must match the submitted identifier and the purpose", () => {
  it("refuses a proof for another destination", async () => {
    const { mem, service, challengeId, issueProof } = setup();
    mem.markProofVerified(challengeId);
    const result = await service.signUp({
      verificationToken: issueProof({ identifier: hmacHex(keys.otpSecret, "other@example.com") }),
      identifier: "newuser@example.com", ...base,
    });
    expect(result).toMatchObject({ ok: false, error: "VERIFICATION_TOKEN_INVALID" });
    expect(mem.isProofConsumed(challengeId)).toBe(false);
  });

  it("refuses a proof for another purpose", async () => {
    const { mem, service, identifier, challengeId, issueProof } = setup();
    mem.markProofVerified(challengeId);
    const result = await service.signUp({
      verificationToken: issueProof({ purpose: "FORGET_PASSWORD" }), identifier, ...base,
    });
    expect(result).toMatchObject({ ok: false, error: "VERIFICATION_TOKEN_INVALID" });
  });

  it("refuses an expired proof", async () => {
    const { mem, service, clock, identifier, challengeId, issueProof } = setup();
    mem.markProofVerified(challengeId);
    const token = issueProof();
    clock.at = new Date(clock.at.getTime() + 16 * 60_000);
    expect(await service.signUp({ verificationToken: token, identifier, ...base }))
      .toMatchObject({ ok: false, error: "VERIFICATION_TOKEN_INVALID" });
  });
});

describe("single use and duplicates", () => {
  it("a proof cannot sign up twice", async () => {
    const { mem, service, identifier, challengeId, issueProof } = setup();
    mem.markProofVerified(challengeId);
    const token = issueProof();
    expect((await service.signUp({ verificationToken: token, identifier, ...base })).ok).toBe(true);
    expect(await service.signUp({ verificationToken: token, identifier, ...base }))
      .toMatchObject({ ok: false, error: "VERIFICATION_TOKEN_INVALID" });
  });

  it("an unverified proof is refused even if the token is well formed", async () => {
    const { service, identifier, issueProof } = setup();
    // Note: no markProofVerified here.
    expect(await service.signUp({ verificationToken: issueProof(), identifier, ...base }))
      .toMatchObject({ ok: false, error: "VERIFICATION_TOKEN_INVALID" });
  });

  it("a duplicate identifier is a typed result, and the proof is spent", async () => {
    const { mem, service, identifier, challengeId, issueProof } = setup();
    mem.markProofVerified(challengeId);
    await service.signUp({ verificationToken: issueProof(), identifier, ...base });
    // A second account for the same identifier, with its own verified proof.
    const second = "challenge-2";
    mem.markProofVerified(second);
    const result = await service.signUp({
      verificationToken: issueProof({ jti: second }), identifier, ...base,
    });
    expect(result).toMatchObject({ ok: false, error: "INVALID_CREDENTIALS" });
    expect(mem.isProofConsumed(second)).toBe(true);
  });
});
