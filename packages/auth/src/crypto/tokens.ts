import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export function hmacHex(key: string, value: string): string {
  return createHmac("sha256", key).update(value).digest("hex");
}

export function generateRefreshToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashRefreshToken(token: string): string {
  return createHmac("sha256", "refresh-token").update(token).digest("hex");
}

const b64url = (input: string) => Buffer.from(input).toString("base64url");

// Minimal signed access token (JWT shape, HS256, kid for rotation).
// The session row is still checked on every request (plan 4.3), so
// revocation is immediate despite the 15-minute token lifetime.
export function signAccessToken(
  key: string,
  kid: string,
  claims: { sub: string; sid: string; exp: number },
): string {
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT", kid }));
  const payload = b64url(JSON.stringify({ ...claims, iat: Math.floor(Date.now() / 1000) }));
  const signature = createHmac("sha256", key)
    .update(`${header}.${payload}`)
    .digest("base64url");
  return `${header}.${payload}.${signature}`;
}

export function verifyAccessToken(
  key: string,
  token: string,
  now: Date,
): { sub: string; sid: string } | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [header, payload, signature] = parts;
  const expected = createHmac("sha256", key)
    .update(`${header}.${payload}`)
    .digest();
  const actual = Buffer.from(signature, "base64url");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return null;
  }
  try {
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString()) as {
      sub?: string;
      sid?: string;
      exp?: number;
    };
    if (!claims.sub || !claims.sid || !claims.exp) return null;
    if (claims.exp * 1000 <= now.getTime()) return null;
    return { sub: claims.sub, sid: claims.sid };
  } catch {
    return null;
  }
}
