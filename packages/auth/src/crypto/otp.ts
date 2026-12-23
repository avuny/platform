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

const HEX_SHA256 = /^[0-9a-f]{64}$/;

/** Constant-time comparison of a submitted code against a stored hash. */
export function verifyOtpHash(
  secret: string,
  challengeId: string,
  code: string,
  storedHash: string,
): boolean {
  // Fail closed on anything that is not a 64-char lowercase hex digest.
  // Checking length alone is not enough: Buffer.from("...", "hex")
  // silently stops at the first non-hex pair, producing a short buffer
  // that timingSafeEqual then throws on. A malformed stored row must
  // read as "no match", never as an exception on the sign-in path.
  if (!HEX_SHA256.test(storedHash)) return false;
  const calculated = hashOtpCode(secret, challengeId, code);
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

/** The claim that keeps a proof and an access token apart, both ways. */
export const PROOF_TYPE = "auth-proof";

/** Purposes bound to a signed-in identity (plan 4.4). */
const BOUND_PURPOSES: ReadonlySet<OtpPurpose> = new Set([
  "ADD_IDENTIFIER",
  "UPDATE_IDENTIFIER",
  "REAUTHENTICATE",
]);
const PURPOSES: ReadonlySet<string> = new Set([
  "SIGN_UP",
  "ADD_IDENTIFIER",
  "UPDATE_IDENTIFIER",
  "FORGET_PASSWORD",
  "REAUTHENTICATE",
]);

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
 * Sign a verification proof (books D8, plan 4.4): HS256, its own secret,
 * a short TTL, a `kid` so the key can rotate (plan 4.6), and an explicit
 * `typ: "auth-proof"` claim. The type claim is what makes the separation
 * real rather than hoped for: verifyProof requires it and the access
 * token verifier refuses any token that carries it, so a proof cannot
 * pass as an access token even if the two secrets are ever misconfigured
 * to the same value.
 */
export function signProof(
  secret: string,
  kid: string,
  payload: ProofPayload,
  ttlSeconds: number,
  /** Injected clock: the service passes its own `now`, tests pass a fake. */
  now: Date = new Date(),
): { token: string; expiresAt: string } {
  const expiresAtDate = new Date(now.getTime() + ttlSeconds * 1000);
  // iat/exp are set from the injected clock, not from `expiresIn`, so the
  // signed expiry and the reported one are the same instant. `expiresIn`
  // would compute from the real clock and a fake clock would move only
  // the string.
  const token = jwt.sign(
    {
      ...payload,
      typ: PROOF_TYPE,
      iat: Math.floor(now.getTime() / 1000),
      exp: Math.floor(expiresAtDate.getTime() / 1000),
    },
    secret,
    { algorithm: "HS256", keyid: kid },
  );
  return { token, expiresAt: expiresAtDate.toISOString() };
}

/**
 * Verify a proof; null when invalid, expired, mistyped, or when the
 * purpose and the identity/session binding do not agree. A bound purpose
 * without its identity (REAUTHENTICATE without session) is refused here
 * rather than downstream, because a proof is what authorises the action.
 */
export function verifyProof(
  secret: string,
  token: string,
  /** The clock the expiry is judged against; the service passes its own. */
  now: Date = new Date(),
): ProofPayload | null {
  try {
    // Expiry is judged below against `now`, not by jwt's real clock, so
    // the signed exp and the check agree under an injected clock.
    const decoded = jwt.verify(token, secret, {
      algorithms: ["HS256"],
      ignoreExpiration: true,
    }) as ProofPayload & jwt.JwtPayload & { typ?: string };
    if (typeof decoded.exp !== "number") return null;
    if (decoded.exp * 1000 <= now.getTime()) return null;
    if (decoded.typ !== PROOF_TYPE) return null;
    if (!decoded.jti || !decoded.identifier) return null;
    if (!PURPOSES.has(decoded.purpose)) return null;
    const purpose = decoded.purpose as OtpPurpose;
    const bound = BOUND_PURPOSES.has(purpose);
    if (bound && !decoded.sub) return null;
    if (purpose === "REAUTHENTICATE" && (!decoded.sub || !decoded.sid)) return null;
    if (!bound && (decoded.sub || decoded.sid)) return null;
    return {
      jti: decoded.jti,
      purpose,
      identifier: decoded.identifier,
      ...(decoded.sub ? { sub: decoded.sub } : {}),
      ...(decoded.sid ? { sid: decoded.sid } : {}),
    };
  } catch {
    return null;
  }
}
