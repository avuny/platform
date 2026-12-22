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
  metadata?: Record<string, unknown>;
}

export const AuthAuditEvent = {
  SIGN_IN: "auth.sign_in",
  SIGN_OUT: "auth.sign_out",
  REFRESH_REUSE_DETECTED: "auth.refresh_reuse_detected",
} as const;
