import type { IdentifierType } from "./rules.js";

export type IdentityStatus = "active" | "suspended" | "deleted";
// Books platforms only (getClientPlatform); no invented "api".
export type SessionPlatform = "web" | "mobile";

export interface Identity {
  id: string;
  status: IdentityStatus;
  securityVersion: number;
  lastSignInAt: Date | null;
  lastActiveAt: Date | null;
  deletedAt: Date | null;
}

export interface IdentifierRecord {
  id: string;
  identityId: string;
  type: IdentifierType;
  valueNormalised: string;
  isPrimary: boolean;
  verifiedAt: Date | null;
}

export interface SessionRecord {
  id: string;
  identityId: string;
  platform: SessionPlatform;
  idleExpiresAt: Date;
  absoluteExpiresAt: Date;
  revokedAt: Date | null;
  revokeReason: string | null;
  ip: string | null;
  userAgent: string | null;
  createdAt: Date;
}

/**
 * S3 account management: one row of a client's session list. The
 * refresh token is deliberately absent - a session list is a display
 * surface, not a credential store.
 */
export interface SessionSummary {
  id: string;
  platform: SessionPlatform;
  createdAt: Date;
  idleExpiresAt: Date;
  absoluteExpiresAt: Date;
  revokedAt: Date | null;
  /** True for the session that made this request. */
  current: boolean;
}

/**
 * S3 account management: one page of a client's session list. `truncated`
 * says the identity has more rows than the page returned, so a client can
 * offer "older sessions" instead of showing a silently short list.
 */
export interface SessionList {
  sessions: SessionSummary[];
  truncated: boolean;
}

export interface RefreshTokenRecord {
  id: string;
  sessionId: string;
  parentId: string | null;
  tokenHash: string;
  usedAt: Date | null;
  retiredAt: Date | null;
  createdAt: Date;
}

// Books audit shape: event_type <area>.<action>, outcome, opaque ids,
// identifier HMAC, never passwords/codes/tokens/raw identifiers.
export interface AuditEventInput {
  eventType: string;
  outcome: "success" | "failure";
  subjectIdentityId?: string | null;
  sessionId?: string | null;
  identifierHmac?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  requestId?: string | null;
  /** Which key version produced the HMACs in this row (schema column). */
  keyVersion?: number | null;
  metadata?: Record<string, unknown>;
}

export const AuthAuditEvent = {
  SIGN_IN: "auth.sign_in",
  SIGN_OUT: "auth.sign_out",
  REFRESH_REUSE_DETECTED: "auth.refresh_reuse_detected",
  // S2 (plan 4.4). Books keys verbatim: plan §3 adopts audit event keys
  // from books and they are immutable once shipped, so the auth.*
  // namespace does not extend to them.
  SIGN_UP: "auth.sign_up",
  // S3: no books original. Books has no identifier-removal route at all
  // (037's originals, 8108701116), so this key is new in platform and is
  // recorded as a divergence rather than presented as a carry-over.
  IDENTIFIER_REMOVED: "auth.identifier_removed",
  // S3 add (issue #12): books has no identifier-add route either, so this key
  // is new in platform and recorded as a divergence, the same way
  // IDENTIFIER_REMOVED above is.
  IDENTIFIER_ADDED: "auth.identifier_added",
  // S3 set-primary (issue #12): books has no set-primary route either, so this
  // key is new in platform and recorded as a divergence, the same way
  // IDENTIFIER_REMOVED and IDENTIFIER_ADDED above are.
  IDENTIFIER_PRIMARY_SET: "auth.identifier_primary_set",
  // S3 usernames (issue #12): new in platform, a divergence like the three
  // above. The duplicate case writes this key with outcome failure and a reason
  // in metadata, so the operator sees it and the caller does not.
  USERNAME_CHANGED: "auth.username_changed",
  // S3: books keys this one verbatim (`auth.password_changed`), so unlike
  // IDENTIFIER_REMOVED it is a carry-over rather than a new key.
  PASSWORD_CHANGED: "auth.password_changed",
  // S3 reset (issue #12): the reset path's own key. The books originals
  // reviewed for S3 carry no reset route, so this key is new in platform and
  // is recorded as a divergence rather than presented as a carry-over.
  PASSWORD_RESET: "auth.password_reset",
  OTP_SENT: "otp.sent",
  OTP_VERIFY_FAILED: "otp.verify_failed",
} as const;
