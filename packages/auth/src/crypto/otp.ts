import crypto from "node:crypto";
import jwt from "jsonwebtoken";

// OTP codes and verification proofs, ported from books
// apps/server/src/api/modules/otp/core/otp.crypto.ts (D-0005).
// Nothing here touches a database: the challenge row, the destination
// and the send limits are deliberately absent from this module, because
// those are the parts S2's open divergences decide.
export const OTP_CODE_LENGTH = 6;

/** Six digits, uniformly drawn (books generateOtpCode). */
export function generateOtpCode(): string {
  const min = 10 ** (OTP_CODE_LENGTH - 1);
  const max = 10 ** OTP_CODE_LENGTH;
  return crypto.randomInt(min, max).toString();
}

/**
 * Hex HMAC-SHA256 of `${challengeId}:${code}` under the OTP secret
 * (books hashOtpCode). The challenge id is part of the message so a
 * stored hash cannot be replayed against a different challenge.
 */
export function hashOtpCode(
  secret: string,
  challengeId: string,
  code: string,
): string {
  return crypto
    .createHmac("sha256", secret)
    .update(`${challengeId}:${code}`)
    .digest("hex");
}

/** Constant-time comparison of a submitted code against a stored hash. */
export function verifyOtpHash(
  secret: string,
  challengeId: string,
  code: string,
  storedHash: string,
): boolean {
  const calculated = hashOtpCode(secret, challengeId, code);
  if (calculated.length !== storedHash.length) return false;
  return crypto.timingSafeEqual(
    Buffer.from(calculated, "hex"),
    Buffer.from(storedHash, "hex"),
  );
}

/** Purposes the plan defines (plan 4.4). REAUTHENTICATE is the plan's addition. */
export type OtpPurpose =
  | "SIGN_UP"
  | "ADD_IDENTIFIER"
  | "UPDATE_IDENTIFIER"
  | "FORGET_PASSWORD"
  | "REAUTHENTICATE";

export interface ProofPayload {
  /** The challenge the proof was issued for; single use is enforced on it. */
  jti: string;
  purpose: OtpPurpose;
  identifier: string;
  /** Set only for purposes bound to a signed-in identity. */
  sub?: string;
  sid?: string;
}

/**
 * Sign a verification proof (books D8): HS256, its own secret, short
 * TTL. Typed and purpose-bound so a proof can never pass as an access
 * token: the access token verifier requires `sub` and `sid` and is
 * keyed separately, and this verifier requires `purpose` and `jti`.
 */
export function signProof(
  secret: string,
  payload: ProofPayload,
  ttlSeconds: number,
): { token: string; expiresAt: string } {
  const expiresAt = new Date(Date.now() + ttlSeconds * 1000).toISOString();
  const token = jwt.sign(payload, secret, {
    algorithm: "HS256",
    expiresIn: ttlSeconds,
  });
  return { token, expiresAt };
}

/** Verify a proof; null when invalid, expired, or missing required claims. */
export function verifyProof(secret: string, token: string): ProofPayload | null {
  try {
    const decoded = jwt.verify(token, secret, {
      algorithms: ["HS256"],
    }) as ProofPayload & jwt.JwtPayload;
    if (!decoded.jti || !decoded.purpose || !decoded.identifier) return null;
    return {
      jti: decoded.jti,
      purpose: decoded.purpose,
      identifier: decoded.identifier,
      ...(decoded.sub ? { sub: decoded.sub } : {}),
      ...(decoded.sid ? { sid: decoded.sid } : {}),
    };
  } catch {
    return null;
  }
}
