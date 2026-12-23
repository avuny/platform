import { describe, expect, it } from "vitest";
import {
  generateOtpCode,
  hashOtpCode,
  verifyOtpHash,
  signProof,
  verifyProof,
  PROOF_TYPE,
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

  it("fails closed on a malformed stored hash, including a 64-char non-hex one", () => {
    expect(verifyOtpHash(OTP_SECRET, "c", "123456", "not-hex")).toBe(false);
    // 64 chars of non-hex: Buffer.from(.., "hex") would decode short and
    // timingSafeEqual would throw, which is why the guard is a pattern
    // test and not a length test.
    expect(verifyOtpHash(OTP_SECRET, "c", "123456", "z".repeat(64))).toBe(false);
    expect(verifyOtpHash(OTP_SECRET, "c", "123456", "AB".repeat(32))).toBe(false);
    expect(verifyOtpHash(OTP_SECRET, "c", "123456", "")).toBe(false);
  });
});

describe("verification proofs (plan 4.4, D-AUTH-07)", () => {
  it("round-trip with purpose, identifier and jti", () => {
    const { token, expiresAt } = signProof(
      PROOF_SECRET, "p1",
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

  it("cannot pass as an access token, even with the same secret and full binding", () => {
    // The hard direction: a REAUTHENTICATE proof carries exactly the
    // sub+sid an access token needs, so only the type claim separates
    // them. Same secret on both sides on purpose.
    const boundProof = signProof(
      PROOF_SECRET, "p1",
      {
        jti: "c1", purpose: "REAUTHENTICATE", identifier: "user@example.com",
        sub: "identity-1", sid: "session-1",
      },
      900,
    ).token;
    expect(verifyAccessToken(PROOF_SECRET, boundProof)).toBeNull();
    const access = signAccessToken(PROOF_SECRET, "k1", { sub: "i1", sid: "s1" }, 900);
    expect(verifyProof(PROOF_SECRET, access.accessToken)).toBeNull();
  });

  it("rejects a proof signed with another secret or a tampered payload", () => {
    const { token } = signProof(
      PROOF_SECRET, "p1",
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
      PROOF_SECRET, "p1",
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

  it("refuses a purpose outside the enum, and a binding that contradicts the purpose", () => {
    const sign = (payload: Record<string, unknown>) =>
      signProof(PROOF_SECRET, "p1", payload as never, 900).token;
    // Any string purpose must not pass through as if it were typed.
    expect(verifyProof(PROOF_SECRET, sign({
      jti: "c", purpose: "LOGIN", identifier: "user@example.com",
    }))).toBeNull();
    // A bound purpose without its identity is refused at the verifier.
    expect(verifyProof(PROOF_SECRET, sign({
      jti: "c", purpose: "ADD_IDENTIFIER", identifier: "user@example.com",
    }))).toBeNull();
    // Re-auth needs the session too, not just the identity.
    expect(verifyProof(PROOF_SECRET, sign({
      jti: "c", purpose: "REAUTHENTICATE", identifier: "user@example.com",
      sub: "identity-1",
    }))).toBeNull();
    // A public purpose must not carry a binding.
    expect(verifyProof(PROOF_SECRET, sign({
      jti: "c", purpose: "SIGN_UP", identifier: "user@example.com",
      sub: "identity-1",
    }))).toBeNull();
  });

  it("carries the proof type claim and a kid for rotation", () => {
    const { token } = signProof(
      PROOF_SECRET, "p1",
      { jti: "c", purpose: "SIGN_UP", identifier: "user@example.com" },
      900,
    );
    const header = JSON.parse(Buffer.from(token.split(".")[0]!, "base64url").toString());
    const payload = JSON.parse(Buffer.from(token.split(".")[1]!, "base64url").toString());
    expect(header.kid).toBe("p1");
    expect(payload.typ).toBe(PROOF_TYPE);
  });

  it("expiry is judged against the injected clock, and exp equals the reported expiry", () => {
    // A clock in the past: this is the case where a real-clock check and
    // the reported expiry disagree, which is what the finding was about.
    const at = new Date("2025-01-01T00:00:00Z");
    const { token, expiresAt } = signProof(
      PROOF_SECRET, "p1",
      { jti: "c", purpose: "SIGN_UP", identifier: "user@example.com" },
      900, at,
    );
    const payload = JSON.parse(Buffer.from(token.split(".")[1]!, "base64url").toString());
    expect(payload.exp * 1000).toBe(new Date(expiresAt).getTime());
    // Valid at the moment of issue by that clock, expired a second past
    // the TTL by the same clock.
    expect(verifyProof(PROOF_SECRET, token, at)).not.toBeNull();
    expect(verifyProof(PROOF_SECRET, token, new Date(at.getTime() + 901_000))).toBeNull();
    // And judged against real time it is long expired, which is what the
    // verifier would have said before the clock was threaded through.
    expect(verifyProof(PROOF_SECRET, token)).toBeNull();
  });
});
