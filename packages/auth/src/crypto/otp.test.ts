import { describe, expect, it } from "vitest";
import {
  generateOtpCode,
  hashOtpCode,
  verifyOtpHash,
  signProof,
  verifyProof,
} from "./otp.js";
import { signAccessToken, verifyAccessToken } from "./tokens.js";

const OTP_SECRET = "test-otp-secret";
const PROOF_SECRET = "test-proof-secret";

describe("otp codes (books shape)", () => {
  it("are six digits, uniformly shaped", () => {
    for (let i = 0; i < 50; i++) {
      const code = generateOtpCode();
      expect(code).toMatch(/^[1-9][0-9]{5}$/);
    }
  });

  it("hash to hex HMAC over challengeId:code and verify constant-time", () => {
    const hash = hashOtpCode(OTP_SECRET, "challenge-1", "123456");
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(verifyOtpHash(OTP_SECRET, "challenge-1", "123456", hash)).toBe(true);
    expect(verifyOtpHash(OTP_SECRET, "challenge-1", "123457", hash)).toBe(false);
    // The challenge id is in the message: the same code cannot be
    // replayed against another challenge.
    expect(verifyOtpHash(OTP_SECRET, "challenge-2", "123456", hash)).toBe(false);
    // A different secret cannot verify it either.
    expect(verifyOtpHash("other-secret", "challenge-1", "123456", hash)).toBe(false);
  });

  it("fails closed on a malformed stored hash", () => {
    expect(verifyOtpHash(OTP_SECRET, "c", "123456", "not-hex")).toBe(false);
  });
});

describe("verification proofs (plan 4.4, D-AUTH-07)", () => {
  it("round-trip with purpose, identifier and jti", () => {
    const { token, expiresAt } = signProof(
      PROOF_SECRET,
      { jti: "challenge-1", purpose: "SIGN_UP", identifier: "user@example.com" },
      900,
    );
    expect(new Date(expiresAt).getTime()).toBeGreaterThan(Date.now());
    expect(verifyProof(PROOF_SECRET, token)).toMatchObject({
      jti: "challenge-1",
      purpose: "SIGN_UP",
      identifier: "user@example.com",
    });
  });

  it("cannot pass as an access token, and an access token cannot pass as a proof", () => {
    const proof = signProof(
      PROOF_SECRET,
      { jti: "c1", purpose: "SIGN_UP", identifier: "user@example.com" },
      900,
    ).token;
    // Access tokens are keyed and shaped differently: no sub/sid here.
    expect(verifyAccessToken(PROOF_SECRET, proof)).toBeNull();
    const access = signAccessToken(PROOF_SECRET, "k1", { sub: "i1", sid: "s1" }, 900);
    expect(verifyProof(PROOF_SECRET, access.accessToken)).toBeNull();
  });

  it("rejects a proof signed with another secret or a tampered payload", () => {
    const { token } = signProof(
      PROOF_SECRET,
      { jti: "c1", purpose: "SIGN_UP", identifier: "user@example.com" },
      900,
    );
    expect(verifyProof("wrong-secret", token)).toBeNull();
    const [header, payload, signature] = token.split(".");
    const decoded = JSON.parse(Buffer.from(payload!, "base64url").toString());
    const forged = Buffer.from(
      JSON.stringify({ ...decoded, purpose: "FORGET_PASSWORD" }),
    ).toString("base64url");
    expect(verifyProof(PROOF_SECRET, `${header}.${forged}.${signature}`)).toBeNull();
  });

  it("keeps the identity and session binding when they are present", () => {
    const { token } = signProof(
      PROOF_SECRET,
      {
        jti: "c2", purpose: "REAUTHENTICATE",
        identifier: "user@example.com", sub: "identity-1", sid: "session-1",
      },
      900,
    );
    expect(verifyProof(PROOF_SECRET, token)).toMatchObject({
      sub: "identity-1", sid: "session-1", purpose: "REAUTHENTICATE",
    });
  });
});
