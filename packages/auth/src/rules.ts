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
  // 254 is the RFC 5321 maximum for an email address; a username or an
  // E.164 number is far shorter, so one ceiling covers all three types.
  // Before this, an identifier of any length reached the HMAC, the store
  // lookup and the audit row.
  identifier: { minLength: 3, maxLength: 254 },
  // Auth request bodies are a handful of short fields; 8 KiB is generous
  // and stops an oversized body before it is parsed.
  requestBodyMaxBytes: 8 * 1024,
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
  if (value.length < authPolicy.identifier.minLength) return null;
  // Over-length is refused the same way a malformed value is: the caller
  // learns "not a usable identifier", not which rule it broke.
  if (value.length > authPolicy.identifier.maxLength) return null;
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

// Expand an IPv6 address to its eight 16-bit groups, or null when it is
// not one. Handles "::" compression, an embedded IPv4 tail
// (::ffff:1.2.3.4) and a zone id (%eth0).
export function expandIpv6(value: string): number[] | null {
  let text = value.trim().toLowerCase();
  const zone = text.indexOf("%");
  if (zone !== -1) text = text.slice(0, zone);
  if (!text.includes(":")) return null;

  const lastColon = text.lastIndexOf(":");
  const tail = text.slice(lastColon + 1);
  if (tail.includes(".")) {
    const octets = tail.split(".");
    if (octets.length !== 4) return null;
    const nums = octets.map((o) => (/^\d{1,3}$/.test(o) ? Number(o) : Number.NaN));
    if (nums.some((n) => Number.isNaN(n) || n > 255)) return null;
    const hi = (((nums[0] as number) << 8) | (nums[1] as number)).toString(16);
    const lo = (((nums[2] as number) << 8) | (nums[3] as number)).toString(16);
    text = `${text.slice(0, lastColon + 1)}${hi}:${lo}`;
  }

  const halves = text.split("::");
  if (halves.length > 2) return null;
  const toGroups = (part: string) => (part === "" ? [] : part.split(":"));
  const head = toGroups(halves[0] as string);
  const rest = halves.length === 2 ? toGroups(halves[1] as string) : [];
  if (halves.length === 1 && head.length !== 8) return null;
  const fill = 8 - head.length - rest.length;
  if (halves.length === 2 && fill < 0) return null;
  const all = [...head, ...Array<string>(halves.length === 2 ? fill : 0).fill("0"), ...rest];
  if (all.length !== 8) return null;
  const groups = all.map((g) => (/^[0-9a-f]{1,4}$/.test(g) ? parseInt(g, 16) : Number.NaN));
  return groups.some((n) => Number.isNaN(n)) ? null : groups;
}

// IPv6 grouped by /64 for throttling (plan 4.2).
//
// The earlier version took the first four colon-separated parts, which is
// only correct for a fully expanded address: "2001:db8::1" became
// "2001:db8::1::/64" and "::1" became "::1::/64", so a compressed
// address got a bucket of its own and one host could evade the throttle
// by writing the same address two ways. Grouping is now done on the
// expanded address, and an IPv4-mapped address groups by its IPv4 value
// so the v4 and v4-mapped forms share one bucket. Anything unparseable
// keeps its own literal key rather than being folded into a shared one.
export function throttleIpKey(ip: string): string {
  const trimmed = ip.trim().toLowerCase();
  if (!trimmed.includes(":")) return trimmed;
  const groups = expandIpv6(trimmed);
  if (!groups) return trimmed;
  const mapped =
    groups.slice(0, 5).every((g) => g === 0) && groups[5] === 0xffff;
  if (mapped) {
    const hi = groups[6] as number;
    const lo = groups[7] as number;
    return `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
  }
  const prefix = groups
    .slice(0, 4)
    .map((g) => g.toString(16))
    .join(":");
  return `${prefix}::/64`;
}
