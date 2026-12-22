import { AuthErrorCode, fail, ok, type AuthResult } from "./errors.js";

// Q2-Q4 defaults approved in plan rev 3 section 10. Q1 (scrypt) is
// superseded by D-0005: books PBKDF2 WebCrypto 100,000 rounds
// (#1641), see crypto/password.ts.
export const authPolicy = {
  accessTokenTtlSeconds: 15 * 60,
  sessionIdleTtlSeconds: 30 * 24 * 60 * 60,
  sessionAbsoluteTtlSeconds: 90 * 24 * 60 * 60,
  refreshGraceCapSeconds: 24 * 60 * 60,
  throttle: { identifierCap: 5, ipCap: 20, windowSeconds: 15 * 60 },
  password: { minLength: 8, maxBytes: 72 },
} as const;

export type IdentifierType = "email" | "phone" | "username";
export interface ClassifiedIdentifier {
  type: IdentifierType;
  valueNormalised: string;
}

// Identifier rules ported from books users/core/identifier.rules.ts
// (D1, D-0005): classify email/phone/username, normalize trim +
// lowercase. D-AUTH-06 (Khaled 2026-12-22): infrastructure accepts
// all three; email-only is a UI restriction, never enforced here.
// name@orgslug (no dot in domain) classifies as username, which is
// the managed-username shape (plan 4.5).
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const E164_RE = /^\+[1-9][0-9]{6,14}$/;

export function normalizeIdentifier(value: string): string {
  return value.trim().toLowerCase();
}

export function classifyIdentifier(raw: string): ClassifiedIdentifier | null {
  const value = normalizeIdentifier(raw);
  if (!value || value.length < 3) return null;
  if (EMAIL_RE.test(value)) return { type: "email", valueNormalised: value };
  if (E164_RE.test(value)) return { type: "phone", valueNormalised: value };
  // A username must not look like an email or phone; spaces forbidden.
  if (!/\s/.test(value)) return { type: "username", valueNormalised: value };
  return null;
}

// D-AUTH-05: validate before consuming any proof; same 422 everywhere.
export function validatePassword(password: string): AuthResult<true> {
  const bytes = new TextEncoder().encode(password).length;
  if (
    password.length < authPolicy.password.minLength ||
    bytes > authPolicy.password.maxBytes
  ) {
    return fail(AuthErrorCode.WEAK_PASSWORD);
  }
  return ok(true);
}

// IPv6 grouped by /64 for throttling (plan 4.2).
export function throttleIpKey(ip: string): string {
  if (!ip.includes(":")) return ip;
  const parts = ip.split(":").slice(0, 4);
  return `${parts.join(":")}::/64`;
}
