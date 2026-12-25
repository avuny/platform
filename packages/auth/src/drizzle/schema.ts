import { sql } from "drizzle-orm";
import {
  boolean, check, index, inet, integer, jsonb, pgEnum, pgTable, text,
  timestamp, uniqueIndex, uuid,
} from "drizzle-orm/pg-core";
import type { AnyPgColumn } from "drizzle-orm/pg-core";

// Auth schema (plan section 6, one home: @avuny/auth/drizzle). Each
// product re-exports this from its db package and generates its own
// migrations; no product redeclares an auth table. Social-ready from
// day one (provider_links), no auto-linking on email match.
//
// Khaled decision 1, 2026-12-25 15:23 EET: "Approve schema as drafted +
// #132 amendments in #166 bundle". The amendments are applied here and
// mapped item by item on #166 and in PR #122. Anything outside that
// bundle needs his word; nothing extra is in this file.
//
// Two conventions that are not visible in the DDL and matter to a
// reader:
// - Table and enum names carry the `auth_` prefix (A1/A2). Books leaves
//   its tables unprefixed; the prefix is the named divergence that
//   keeps a multi-kernel database readable (D-0006/D-0007).
// - Primary keys are app-generated UUIDv7 (L2). There is deliberately
//   no `defaultRandom()`: a UUIDv4 default would defeat the ordering
//   UUIDv7 exists to give, and the adapter generates the id.

const timestamptz = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => timestamptz("created_at").notNull().defaultNow();
const pk = () => uuid("id").primaryKey();

export const identityStatusEnum = pgEnum("auth_identity_status", [
  "active", "suspended", "deleted",
]);
export const identifierTypeEnum = pgEnum("auth_identifier_type", [
  "email", "phone", "username",
]);
export const auditOutcomeEnum = pgEnum("auth_audit_outcome", ["success", "failure"]);

export const identities = pgTable(
  "auth_identities",
  {
    id: pk(),
    status: identityStatusEnum("status").notNull().default("active"),
    securityVersion: integer("security_version").notNull().default(1),
    lastSignInAt: timestamptz("last_sign_in_at"),
    // Books updateUserLastActive on refresh (M1). The approved draft
    // omitted the column while the port, the service and the memory
    // store all assumed it.
    lastActiveAt: timestamptz("last_active_at"),
    deletedAt: timestamptz("deleted_at"),
    createdAt: createdAt(),
  },
  (t) => [
    check("auth_identities_security_version_check", sql`${t.securityVersion} >= 1`),
  ],
);

export const identityIdentifiers = pgTable(
  "auth_identity_identifiers",
  {
    id: pk(),
    identityId: uuid("identity_id").notNull().references(() => identities.id, { onDelete: "cascade" }),
    type: identifierTypeEnum("type").notNull(),
    valueNormalised: text("value_normalised").notNull(),
    isPrimary: boolean("is_primary").notNull().default(false),
    verifiedAt: timestamptz("verified_at"),
    tombstonedUntil: timestamptz("tombstoned_until"),
    createdAt: createdAt(),
  },
  (t) => [
    // H1: the uniques are partial. A tombstoned identifier must not
    // block its value from being claimed again after erasure.
    uniqueIndex("auth_identity_identifiers_type_value_uidx")
      .on(t.type, t.valueNormalised)
      .where(sql`${t.tombstonedUntil} is null`),
    uniqueIndex("auth_identity_identifiers_one_primary_uidx")
      .on(t.identityId)
      .where(sql`${t.isPrimary} and ${t.tombstonedUntil} is null`),
    // H1: a primary identifier has to be a verified one.
    check(
      "auth_identity_identifiers_primary_verified_check",
      sql`not ${t.isPrimary} or ${t.verifiedAt} is not null`,
    ),
  ],
);

export const passwordCredentials = pgTable("auth_password_credentials", {
  identityId: uuid("identity_id")
    .primaryKey()
    .references(() => identities.id, { onDelete: "cascade" }),
  // B1: the hash string is the single source of truth (algorithm and
  // work factor travel inside it, books `password_hash` shape).
  hash: text("hash").notNull(),
  updatedAt: timestamptz("updated_at").notNull().defaultNow(),
});

// No auto-linking: unique (provider, subject) and (identity, provider);
// linking requires a re-authenticated user or proof of that email (4.5).
export const providerLinks = pgTable(
  "auth_provider_links",
  {
    id: pk(),
    identityId: uuid("identity_id").notNull().references(() => identities.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    subject: text("subject").notNull(),
    emailAtLink: text("email_at_link"),
    emailVerifiedAtLink: boolean("email_verified_at_link"),
    tokenEncrypted: text("token_encrypted"),
    keyVersion: integer("key_version"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("auth_provider_links_provider_subject_uidx").on(t.provider, t.subject),
    uniqueIndex("auth_provider_links_identity_provider_uidx").on(t.identityId, t.provider),
    // J1: provider is a closed list rather than free text, because a
    // typo in a provider name is a silent account-linking bug.
    check(
      "auth_provider_links_provider_check",
      sql`${t.provider} in ('google', 'apple', 'github', 'microsoft')`,
    ),
    // J1: the encrypted token and its key version travel together.
    check(
      "auth_provider_links_token_key_pair_check",
      sql`(${t.tokenEncrypted} is null) = (${t.keyVersion} is null)`,
    ),
  ],
);

export const sessions = pgTable(
  "auth_sessions",
  {
    id: pk(),
    identityId: uuid("identity_id").notNull().references(() => identities.id, { onDelete: "cascade" }),
    platform: text("platform").notNull(),
    // E1: when the user actually authenticated. Refresh never moves it;
    // created_at stays the absolute-expiry anchor.
    authenticatedAt: timestamptz("authenticated_at").notNull(),
    idleExpiresAt: timestamptz("idle_expires_at").notNull(),
    absoluteExpiresAt: timestamptz("absolute_expires_at").notNull(),
    revokedAt: timestamptz("revoked_at"),
    revokeReason: text("revoke_reason"),
    ip: inet("ip"),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
  },
  (t) => [
    // K1: the live-session lookup is the hot path, so the index is
    // partial on exactly that predicate.
    index("auth_sessions_identity_live_idx")
      .on(t.identityId)
      .where(sql`${t.revokedAt} is null`),
    check("auth_sessions_platform_check", sql`${t.platform} in ('web', 'mobile')`),
    check("auth_sessions_expiry_order_check", sql`${t.idleExpiresAt} <= ${t.absoluteExpiresAt}`),
  ],
);

// One row per refresh token, hashed (plan 4.3 rotation table).
export const refreshTokens = pgTable(
  "auth_refresh_tokens",
  {
    id: pk(),
    sessionId: uuid("session_id").notNull().references(() => sessions.id, { onDelete: "cascade" }),
    // I1: a deleted parent must not take its replacement with it.
    parentId: uuid("parent_id").references((): AnyPgColumn => refreshTokens.id, {
      onDelete: "set null",
    }),
    tokenHash: text("token_hash").notNull(),
    usedAt: timestamptz("used_at"),
    retiredAt: timestamptz("retired_at"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("auth_refresh_tokens_token_hash_uidx").on(t.tokenHash),
    index("auth_refresh_tokens_session_id_idx").on(t.sessionId),
    index("auth_refresh_tokens_parent_id_idx").on(t.parentId),
  ],
);

// Plan 4.4: one live challenge per identifier and purpose, and the
// definition of "live" is books' (D-0005): a row that is neither
// verified nor consumed is pending. Issuing a code closes the pending
// row first, in the same transaction, and this index makes a concurrent
// send fail instead of creating two. A verified but unconsumed row does
// not hold the slot, so a resend after a successful verify is allowed.
export const otpChallenges = pgTable(
  "auth_otp_challenges",
  {
    id: pk(),
    purpose: text("purpose").notNull(),
    identifierHmac: text("identifier_hmac").notNull(),
    codeHmac: text("code_hmac").notNull(),
    keyVersion: integer("key_version").notNull(),
    // I1: erasing an identity must not erase the audit trail of the
    // challenge, so these are SET NULL, not CASCADE.
    identityId: uuid("identity_id").references(() => identities.id, { onDelete: "set null" }),
    sessionId: uuid("session_id").references(() => sessions.id, { onDelete: "set null" }),
    attempts: integer("attempts").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull(),
    expiresAt: timestamptz("expires_at").notNull(),
    verifiedAt: timestamptz("verified_at"),
    consumedAt: timestamptz("consumed_at"),
    createdAt: createdAt(),
  },
  (t) => [
    // Books D7, same predicate and column order as otps.ts.
    uniqueIndex("auth_otp_challenges_one_pending_uidx")
      .on(t.identifierHmac, t.purpose)
      .where(sql`${t.verifiedAt} is null and ${t.consumedAt} is null`),
    index("auth_otp_challenges_expires_at_idx").on(t.expiresAt),
    index("auth_otp_challenges_identity_id_idx").on(t.identityId),
    // J1: the purpose list is the one crypto/otp.ts defines.
    check(
      "auth_otp_challenges_purpose_check",
      sql`${t.purpose} in ('SIGN_UP', 'ADD_IDENTIFIER', 'UPDATE_IDENTIFIER', 'FORGET_PASSWORD', 'REAUTHENTICATE')`,
    ),
    check("auth_otp_challenges_attempts_check", sql`${t.attempts} >= 0`),
    check(
      "auth_otp_challenges_attempt_bounds_check",
      sql`${t.maxAttempts} > 0 and ${t.attempts} <= ${t.maxAttempts}`,
    ),
    check("auth_otp_challenges_expiry_order_check", sql`${t.expiresAt} > ${t.createdAt}`),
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
  (t) => [
    uniqueIndex("auth_throttle_scope_key_window_uidx").on(t.scope, t.keyHmac, t.windowStart),
    index("auth_throttle_window_start_idx").on(t.windowStart),
    check("auth_throttle_count_check", sql`${t.count} >= 0`),
  ],
);

export const providerRevocations = pgTable("auth_provider_revocations", {
  id: pk(),
  provider: text("provider").notNull(),
  tokenEncrypted: text("token_encrypted").notNull(),
  keyVersion: integer("key_version").notNull(),
  attempts: integer("attempts").notNull().default(0),
  nextAttemptAt: timestamptz("next_attempt_at").notNull().defaultNow(),
  createdAt: createdAt(),
});

// Books shape: no FKs, audit outlives identities; metadata IDs only.
// N2: prev_hash/row_hash carry the HMAC chain, so a deleted or edited
// row is detectable without touching the rows themselves. N1's grants
// live in the migrations, not in this file.
export const auditEvents = pgTable(
  "auth_audit_events",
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
    prevHash: text("prev_hash"),
    rowHash: text("row_hash").notNull(),
  },
  (t) => [
    index("auth_audit_events_subject_occurred_idx").on(t.subjectIdentityId, t.occurredAt),
    index("auth_audit_events_type_occurred_idx").on(t.eventType, t.occurredAt),
  ],
);
