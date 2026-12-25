import { sql } from "drizzle-orm";
import {
  boolean, index, inet, integer, jsonb, pgEnum, pgTable, text,
  timestamp, uniqueIndex, uuid,
} from "drizzle-orm/pg-core";

// SCHEMA DRAFT — plan section 6, one home: @avuny/auth/drizzle.
// Khaled gate: schema approved before any migration is written.
// Each product re-exports this from its db package and generates its
// own migrations; no product redeclares an auth table. Social-ready
// from day one (provider_links), no auto-linking on email match.
const pk = () => uuid("id").primaryKey().defaultRandom();
const timestamptz = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => timestamptz("created_at").notNull().defaultNow();

export const identityStatusEnum = pgEnum("identity_status", [
  "active", "suspended", "deleted",
]);
export const identifierTypeEnum = pgEnum("identifier_type", [
  "email", "phone", "username",
]);
export const auditOutcomeEnum = pgEnum("audit_outcome", ["success", "failure"]);

export const identities = pgTable("identities", {
  id: pk(),
  status: identityStatusEnum("status").notNull().default("active"),
  securityVersion: integer("security_version").notNull().default(1),
  lastSignInAt: timestamptz("last_sign_in_at"),
  // Books updateUserLastActive on refresh. The approved draft omitted
  // this column while AuthStore.touchLastActive, the service's refresh
  // path, the memory store and books all assumed it; added in 0001
  // (#10, ruling requested on #6 at 11:12 and not received).
  lastActiveAt: timestamptz("last_active_at"),
  deletedAt: timestamptz("deleted_at"),
  createdAt: createdAt(),
});

export const identityIdentifiers = pgTable(
  "identity_identifiers",
  {
    id: pk(),
    identityId: uuid("identity_id").notNull().references(() => identities.id),
    type: identifierTypeEnum("type").notNull(),
    valueNormalised: text("value_normalised").notNull(),
    isPrimary: boolean("is_primary").notNull().default(false),
    verifiedAt: timestamptz("verified_at"),
    tombstonedUntil: timestamptz("tombstoned_until"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("identity_identifiers_type_value_uidx").on(t.type, t.valueNormalised)],
);

export const passwordCredentials = pgTable("password_credentials", {
  identityId: uuid("identity_id").primaryKey().references(() => identities.id),
  hash: text("hash").notNull(),
  algorithm: text("algorithm").notNull(), // pbkdf2-sha256 | bcrypt-legacy (books formats, D-0005)
  params: jsonb("params").$type<Record<string, unknown>>().notNull().default({}),
  updatedAt: timestamptz("updated_at").notNull().defaultNow(),
});

// No auto-linking: unique (provider, subject) and (identity, provider);
// linking requires re-authenticated user or proof of that email (4.5).
export const providerLinks = pgTable(
  "provider_links",
  {
    id: pk(),
    identityId: uuid("identity_id").notNull().references(() => identities.id),
    provider: text("provider").notNull(),
    subject: text("subject").notNull(),
    emailAtLink: text("email_at_link"),
    emailVerifiedAtLink: boolean("email_verified_at_link"),
    tokenEncrypted: text("token_encrypted"),
    keyVersion: integer("key_version"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("provider_links_provider_subject_uidx").on(t.provider, t.subject),
    uniqueIndex("provider_links_identity_provider_uidx").on(t.identityId, t.provider),
  ],
);

export const sessions = pgTable(
  "sessions",
  {
    id: pk(),
    identityId: uuid("identity_id").notNull().references(() => identities.id),
    platform: text("platform").notNull(),
    idleExpiresAt: timestamptz("idle_expires_at").notNull(),
    absoluteExpiresAt: timestamptz("absolute_expires_at").notNull(),
    revokedAt: timestamptz("revoked_at"),
    revokeReason: text("revoke_reason"),
    ip: inet("ip"),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
  },
  (t) => [index("sessions_identity_id_idx").on(t.identityId)],
);

// One row per refresh token, hashed (plan 4.3 rotation table).
export const refreshTokens = pgTable(
  "refresh_tokens",
  {
    id: pk(),
    sessionId: uuid("session_id").notNull().references(() => sessions.id),
    parentId: uuid("parent_id"),
    tokenHash: text("token_hash").notNull(),
    usedAt: timestamptz("used_at"),
    retiredAt: timestamptz("retired_at"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("refresh_tokens_token_hash_uidx").on(t.tokenHash),
    index("refresh_tokens_parent_id_idx").on(t.parentId),
  ],
);

// Plan 4.4: one live challenge per identifier and purpose, and the
// definition of "live" is books' (D-0005, packages/db user/otps.ts D7):
// a row that is neither verified nor consumed is pending. Issuing a code
// closes the pending row first, in the same transaction, and this index
// makes a concurrent send fail instead of creating two. A verified but
// unconsumed row does not hold the slot, so a resend after a successful
// verify is allowed. Books has no separate voided column: a failed send,
// a supersede and an attempt kill all close the row with consumed_at.
export const otpChallenges = pgTable(
  "otp_challenges",
  {
    id: pk(),
    purpose: text("purpose").notNull(),
    identifierHmac: text("identifier_hmac").notNull(),
    codeHmac: text("code_hmac").notNull(),
    keyVersion: integer("key_version").notNull(),
    identityId: uuid("identity_id"),
    sessionId: uuid("session_id"),
    attempts: integer("attempts").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull(),
    expiresAt: timestamptz("expires_at").notNull(),
    verifiedAt: timestamptz("verified_at"),
    consumedAt: timestamptz("consumed_at"),
    createdAt: createdAt(),
  },
  (t) => [
    // Books D7, same predicate and column order as otps.ts.
    uniqueIndex("otp_challenges_one_pending_uidx")
      .on(t.identifierHmac, t.purpose)
      .where(sql`${t.verifiedAt} is null and ${t.consumedAt} is null`),
  ],
);

// Counter table with reservations; audit rows never counted (4.2).
export const authThrottle = pgTable(
  "auth_throttle",
  {
    id: pk(),
    scope: text("scope").notNull(),
    keyHmac: text("key_hmac").notNull(),
    windowStart: timestamptz("window_start").notNull(),
    count: integer("count").notNull().default(0),
  },
  (t) => [uniqueIndex("auth_throttle_scope_key_window_uidx").on(t.scope, t.keyHmac, t.windowStart)],
);

export const providerRevocations = pgTable("provider_revocations", {
  id: pk(),
  provider: text("provider").notNull(),
  tokenEncrypted: text("token_encrypted").notNull(),
  keyVersion: integer("key_version").notNull(),
  attempts: integer("attempts").notNull().default(0),
  nextAttemptAt: timestamptz("next_attempt_at").notNull().defaultNow(),
  createdAt: createdAt(),
});

// Books shape: no FKs, audit outlives identities; metadata IDs only.
export const auditEvents = pgTable(
  "audit_events",
  {
    id: pk(),
    occurredAt: timestamptz("occurred_at").notNull().defaultNow(),
    eventType: text("event_type").notNull(),
    outcome: auditOutcomeEnum("outcome").notNull(),
    subjectIdentityId: uuid("subject_identity_id"),
    sessionId: uuid("session_id"),
    identifierHmac: text("identifier_hmac"),
    keyVersion: integer("key_version"),
    ipAddress: inet("ip_address"),
    userAgent: text("user_agent"),
    requestId: text("request_id"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
  },
  (t) => [
    index("audit_events_subject_occurred_idx").on(t.subjectIdentityId, t.occurredAt),
    index("audit_events_type_occurred_idx").on(t.eventType, t.occurredAt),
  ],
);
