import { AuthErrorCode, fail, ok, type AuthResult } from "./errors.js";

// Q1-Q4 defaults approved in plan rev 3 section 10.
export const authPolicy = {
  scrypt: { N: 2 ** 14, r: 8, p: 5, keyLength: 64 },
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

// D-AUTH-06 (Khaled 2026-12-22): infrastructure accepts email, phone
// and username; email-only is a UI restriction, never enforced here.
// Types never overlap (plan 4.5): email domain has a dot, managed
// username is name@orgslug (no dot), plain username has no @, phone
// is E.164.
export function classifyIdentifier(raw: string): ClassifiedIdentifier | null {
  const value = raw.trim();
  if (!value) return null;
  if (/^\+[1-9]\d{6,14}$/.test(value)) {
    return { type: "phone", valueNormalised: value };
  }
  const at = value.lastIndexOf("@");
  if (at > 0) {
    const domain = value.slice(at + 1).toLowerCase();
    if (!domain) return null;
    if (domain.includes(".")) {
      return { type: "email", valueNormalised: value.toLowerCase() };
    }
    return { type: "username", valueNormalised: value.toLowerCase() };
  }
  if (/^[a-zA-Z0-9_.-]+$/.test(value)) {
    return { type: "username", valueNormalised: value.toLowerCase() };
  }
  return null;
}

// D-AUTH-05: validate before consuming any proof; same 422 everywhere.
export function validatePassword(password: string): AuthResult<true> {
  const bytes = new TextEncoder().encode(password).length;
  if (
    password.length < authPolicy.password.minLength ||
    bytes > authPolicy.password.maxBytes
  ) {
    return fail(AuthErrorCode.WEAK_PASSWORD, "Password is too weak");
  }
  return ok(true);
}

// IPv6 grouped by /64 for throttling (plan 4.2).
export function throttleIpKey(ip: string): string {
  if (!ip.includes(":")) return ip;
  const parts = ip.split(":").slice(0, 4);
  return `${parts.join(":")}::/64`;
}
