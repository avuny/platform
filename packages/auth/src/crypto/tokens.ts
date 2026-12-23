import crypto from "node:crypto";
import jwt from "jsonwebtoken";

// Ported from books apps/server/src/api/modules/auth/core/
// auth.crypto.ts (D-0005). Named plan divergence kept: kid header
// for key rotation (plan 4.6); books signs without one.
export function hmacHex(key: string, value: string): string {
  return crypto.createHmac("sha256", key).update(value).digest("hex");
}

/** Opaque high-entropy 32-byte refresh token, base64url (books D4). */
export function generateRefreshToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

/** Hash a refresh token for storage/lookup: hex SHA-256 (books D4). */
export function hashRefreshToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export interface AccessTokenPayload {
  sub: string; // identityId
  sid: string; // sessionId
}

/**
 * Sign an access token JWT (books D3): HS256, sub + sid, jsonwebtoken
 * — never hand-rolled. The session row is still checked on every
 * request (plan 4.3), so revocation is immediate.
 */
export function signAccessToken(
  key: string,
  kid: string,
  payload: AccessTokenPayload,
  ttlSeconds: number,
): { accessToken: string; accessTokenExpiresAt: string } {
  const expiresAt = new Date(Date.now() + ttlSeconds * 1000).toISOString();
  const accessToken = jwt.sign(payload, key, {
    algorithm: "HS256",
    expiresIn: ttlSeconds,
    keyid: kid,
  });
  return { accessToken, accessTokenExpiresAt: expiresAt };
}

/**
 * Verify an access token JWT; payload if valid, null otherwise.
 * A token carrying the proof type claim is refused outright, so a
 * verification proof cannot pass as an access token even under a shared
 * secret (plan 4.4: typed so a proof can never pass as one).
 */
export function verifyAccessToken(
  key: string,
  token: string,
): AccessTokenPayload | null {
  try {
    const decoded = jwt.verify(token, key, {
      algorithms: ["HS256"],
    }) as AccessTokenPayload & jwt.JwtPayload & { typ?: string };
    if (decoded.typ) return null;
    if (!decoded.sub || !decoded.sid) return null;
    return { sub: decoded.sub, sid: decoded.sid };
  } catch {
    return null;
  }
}
