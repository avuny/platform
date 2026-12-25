import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type { AuthStore } from "../ports.js";
import type { OtpChallengeRecord, OtpStore } from "../otp/ports.js";
import type { RedeemSignUpInput, RedeemSignUpOutcome, SignUpStore } from "../signup/ports.js";
import type {
  AuditEventInput, Identity, IdentifierRecord, RefreshTokenRecord, SessionRecord,
} from "../types.js";

// Drizzle adapters for the three auth ports (plan 5.2: ./drizzle is the
// only production implementation). Every operation the port docblocks
// call conditional is one statement whose WHERE clause carries the
// condition, never a read followed by a write: a pre-check is exactly
// the race the condition exists to lose.
//
// Statements are written in SQL rather than through the query builder
// so the condition is visible in the file a reviewer reads, and so
// `on conflict ... where` and `for update` are not at the mercy of
// builder-version differences.

type Db = NodePgDatabase<Record<string, never>>;

// L2: primary keys are app-generated UUIDv7, so the id is time-ordered
// and no database default is needed (schema.ts has no defaultRandom()).
export function uuidv7(): string {
  const bytes = randomBytes(16);
  const ts = BigInt(Date.now());
  for (let i = 0; i < 6; i += 1) {
    bytes[i] = Number((ts >> BigInt(8 * (5 - i))) & 0xffn);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x70;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
type Row = Record<string, unknown>;

const date = (v: unknown): Date | null => (v == null ? null : v instanceof Date ? v : new Date(String(v)));
const str = (v: unknown): string | null => (v == null ? null : String(v));

function toIdentity(r: Row): Identity {
  return {
    id: String(r.id),
    status: r.status as Identity["status"],
    securityVersion: Number(r.security_version),
    lastSignInAt: date(r.last_sign_in_at),
    // No last_active_at column in the approved draft; see touchLastActive.
    lastActiveAt: date(r.last_active_at),
    deletedAt: date(r.deleted_at),
  };
}

function toIdentifier(r: Row): IdentifierRecord {
  return {
    id: String(r.id),
    identityId: String(r.identity_id),
    type: r.type as IdentifierRecord["type"],
    valueNormalised: String(r.value_normalised),
    isPrimary: Boolean(r.is_primary),
    verifiedAt: date(r.verified_at),
  };
}

function toSession(r: Row): SessionRecord {
  return {
    id: String(r.id),
    identityId: String(r.identity_id),
    platform: r.platform as SessionRecord["platform"],
    idleExpiresAt: date(r.idle_expires_at)!,
    absoluteExpiresAt: date(r.absolute_expires_at)!,
    revokedAt: date(r.revoked_at),
    revokeReason: str(r.revoke_reason),
    ip: str(r.ip),
    userAgent: str(r.user_agent),
    createdAt: date(r.created_at)!,
  };
}

function toRefreshToken(r: Row): RefreshTokenRecord {
  return {
    id: String(r.id),
    sessionId: String(r.session_id),
    parentId: str(r.parent_id),
    tokenHash: String(r.token_hash),
    usedAt: date(r.used_at),
    retiredAt: date(r.retired_at),
    createdAt: date(r.created_at)!,
  };
}

function toChallenge(r: Row): OtpChallengeRecord {
  return {
    id: String(r.id),
    purpose: r.purpose as OtpChallengeRecord["purpose"],
    identifierHmac: String(r.identifier_hmac),
    codeHmac: String(r.code_hmac),
    keyVersion: Number(r.key_version),
    identityId: str(r.identity_id),
    sessionId: str(r.session_id),
    attempts: Number(r.attempts),
    maxAttempts: Number(r.max_attempts),
    expiresAt: date(r.expires_at)!,
    verifiedAt: date(r.verified_at),
    consumedAt: date(r.consumed_at),
    createdAt: date(r.created_at)!,
  };
}

async function writeAudit(db: Db, event: AuditEventInput): Promise<void> {
  // N2: each row carries the hash of the row before it and its own hash,
  // computed in the same statement that reads the predecessor, so a
  // deleted or edited row is detectable without touching the rows. The
  // chain is sha256 here because the audit port carries no key yet;
  // threading an HMAC key through it is LATER work and is named as such
  // on #166 rather than implied to be done.
  const canonical = JSON.stringify({
    eventType: event.eventType,
    outcome: event.outcome,
    subjectIdentityId: event.subjectIdentityId ?? null,
    sessionId: event.sessionId ?? null,
    identifierHmac: event.identifierHmac ?? null,
    keyVersion: event.keyVersion ?? null,
    ipAddress: event.ipAddress ?? null,
    userAgent: event.userAgent ?? null,
    requestId: event.requestId ?? null,
    metadata: event.metadata ?? {},
  });
  await db.execute(sql`
    insert into auth_audit_events (
      id, event_type, outcome, subject_identity_id, session_id, identifier_hmac,
      key_version, ip_address, user_agent, request_id, metadata, prev_hash, row_hash
    )
    select
      ${uuidv7()}, ${event.eventType}, ${event.outcome},
      ${event.subjectIdentityId ?? null}, ${event.sessionId ?? null},
      ${event.identifierHmac ?? null}, ${event.keyVersion ?? null},
      ${event.ipAddress ?? null}, ${event.userAgent ?? null},
      ${event.requestId ?? null}, ${JSON.stringify(event.metadata ?? {})}::jsonb,
      p.prev,
      encode(sha256(convert_to(p.prev || ${canonical}, 'utf8')), 'hex')
    from (
      select coalesce(
        (select row_hash from auth_audit_events order by occurred_at desc, id desc limit 1), ''
      ) as prev
    ) p`);
}

export function createDrizzleAuthStore(db: Db): AuthStore {
  return {
    async findIdentifier(type, valueNormalised) {
      // Aliased explicitly: both tables have id/created_at, and a plain
      // i.*, id.* would let the identifier's id overwrite the identity's
      // in the row object.
      const { rows } = await db.execute(sql`
        select
          ident.id as id, ident.identity_id as identity_id, ident.type as type,
          ident.value_normalised as value_normalised, ident.is_primary as is_primary,
          ident.verified_at as verified_at,
          i.id as identity_id_pk, i.status as status,
          i.security_version as security_version, i.last_sign_in_at as last_sign_in_at,
          i.deleted_at as deleted_at
        from auth_identity_identifiers ident
        join auth_identities i on i.id = ident.identity_id
        where ident.type = ${type} and ident.value_normalised = ${valueNormalised}
        limit 1`);
      const row = rows[0] as Row | undefined;
      if (!row) return null;
      return {
        identifier: toIdentifier(row),
        identity: toIdentity({ ...row, id: row.identity_id_pk }),
      };
    },

    async getPasswordHash(identityId) {
      const { rows } = await db.execute(sql`
        select hash from auth_password_credentials where identity_id = ${identityId} limit 1`);
      return rows[0] ? String((rows[0] as Row).hash) : null;
    },

    async getIdentity(identityId) {
      const { rows } = await db.execute(sql`
        select * from auth_identities where id = ${identityId} limit 1`);
      return rows[0] ? toIdentity(rows[0] as Row) : null;
    },

    // One conditional upsert per counter row (plan 4.2): the cap is in
    // the WHERE of the conflict branch, so concurrent callers cannot all
    // read count = cap-1 and all be allowed.
    async reserveThrottle(scope, keyHmac, windowStart, cap) {
      const { rows } = await db.execute(sql`
        insert into auth_throttle (id, scope, key_hmac, window_start, count)
        values (${uuidv7()}, ${scope}, ${keyHmac}, ${windowStart.toISOString()}, 1)
        on conflict (scope, key_hmac, window_start)
        do update set count = auth_throttle.count + 1
        where auth_throttle.count < ${cap}
        returning count`);
      return rows.length > 0;
    },

    async releaseThrottle(scope, keyHmac, windowStart) {
      await db.execute(sql`
        update auth_throttle set count = greatest(count - 1, 0)
        where scope = ${scope} and key_hmac = ${keyHmac}
          and window_start = ${windowStart.toISOString()}`);
    },

    async clearThrottle(scope, keyHmac) {
      await db.execute(sql`
        delete from auth_throttle where scope = ${scope} and key_hmac = ${keyHmac}`);
    },

    // Locks the identity row, re-checks status and security_version
    // against what the caller read before the password check, then
    // writes the session and its first refresh token in one transaction.
    async createSession(input) {
      return db.transaction(async (tx) => {
        const locked = await tx.execute(sql`
          select id, status, security_version from auth_identities
          where id = ${input.identityId} for update`);
        const identity = locked.rows[0] as Row | undefined;
        if (!identity) return null;
        if (identity.status !== "active") return null;
        if (Number(identity.security_version) !== input.expectedSecurityVersion) return null;

        const sessionRows = await tx.execute(sql`
          insert into auth_sessions (
            id, identity_id, platform, authenticated_at, idle_expires_at,
            absolute_expires_at, ip, user_agent
          ) values (
            ${uuidv7()}, ${input.identityId}, ${input.platform}, now(),
            ${input.idleExpiresAt.toISOString()},
            ${input.absoluteExpiresAt.toISOString()}, ${input.ip}, ${input.userAgent}
          ) returning *`);
        const session = toSession(sessionRows.rows[0] as Row);

        const tokenRows = await tx.execute(sql`
          insert into auth_refresh_tokens (id, session_id, parent_id, token_hash)
          values (${uuidv7()}, ${session.id}, null, ${input.refreshTokenHash}) returning *`);
        const refreshToken = toRefreshToken(tokenRows.rows[0] as Row);

        return { session, refreshToken };
      });
    },

    async getSession(sessionId) {
      const { rows } = await db.execute(sql`
        select * from auth_sessions where id = ${sessionId} limit 1`);
      return rows[0] ? toSession(rows[0] as Row) : null;
    },

    async findRefreshToken(tokenHash) {
      const { rows } = await db.execute(sql`
        select * from auth_refresh_tokens where token_hash = ${tokenHash} limit 1`);
      return rows[0] ? toRefreshToken(rows[0] as Row) : null;
    },

    async getRefreshToken(id) {
      const { rows } = await db.execute(sql`
        select * from auth_refresh_tokens where id = ${id} limit 1`);
      return rows[0] ? toRefreshToken(rows[0] as Row) : null;
    },

    async findRefreshTokenByParent(parentId) {
      const { rows } = await db.execute(sql`
        select * from auth_refresh_tokens where parent_id = ${parentId}
        order by created_at desc limit 1`);
      return rows[0] ? toRefreshToken(rows[0] as Row) : null;
    },

    // Conditional rotation (plan 4.3): the presented row is marked used
    // only if it is still in the state the caller expected, and the
    // replacement is inserted in the same transaction. Null means the
    // caller lost the race, which the service reads as reuse.
    async rotateRefreshToken({ presentedId, newTokenHash, now, expect }) {
      return db.transaction(async (tx) => {
        const updated = expect === "current"
          ? await tx.execute(sql`
              update auth_refresh_tokens set used_at = ${now.toISOString()}
              where id = ${presentedId} and used_at is null and retired_at is null
              returning *`)
          : await tx.execute(sql`
              update auth_refresh_tokens set used_at = ${now.toISOString()}
              where id = ${presentedId} and used_at is not null and retired_at is null
              returning *`);
        const presented = updated.rows[0] as Row | undefined;
        if (!presented) return null;
        const inserted = await tx.execute(sql`
          insert into auth_refresh_tokens (id, session_id, parent_id, token_hash)
          values (${uuidv7()}, ${String(presented.session_id)}, ${presentedId}, ${newTokenHash})
          returning *`);
        return toRefreshToken(inserted.rows[0] as Row);
      });
    },

    async retireRefreshToken(id, now) {
      const { rows } = await db.execute(sql`
        update auth_refresh_tokens set retired_at = ${now.toISOString()}
        where id = ${id} and retired_at is null
        returning id`);
      return rows.length > 0;
    },

    async revokeSession(sessionId, reason, now) {
      await db.execute(sql`
        update auth_sessions set revoked_at = ${now.toISOString()}, revoke_reason = ${reason}
        where id = ${sessionId} and revoked_at is null`);
    },

    async revokeAllSessions(identityId, reason, now) {
      const { rows } = await db.execute(sql`
        update auth_sessions set revoked_at = ${now.toISOString()}, revoke_reason = ${reason}
        where identity_id = ${identityId} and revoked_at is null
        returning id`);
      return rows.length;
    },

    async setIdentityStatus(identityId, status, now) {
      const { rows } = await db.execute(sql`
        update auth_identities set status = ${status},
          deleted_at = case when ${status} = 'deleted' then ${now.toISOString()}::timestamptz else deleted_at end
        where id = ${identityId} returning *`);
      return rows[0] ? toIdentity(rows[0] as Row) : null;
    },

    async touchLastSignIn(identityId, now) {
      await db.execute(sql`
        update auth_identities set last_sign_in_at = ${now.toISOString()}
        where id = ${identityId}`);
    },

    // Books updateUserLastActive on refresh. The column is additive
    // (migration 0001): the approved draft omitted it while this port,
    // the service's refresh path, the memory store and books all
    // assumed it. The service wraps this call in .catch(() =>
    // undefined), which is exactly why it must be a real write and not
    // a silent no-op.
    async touchLastActive(identityId, now) {
      await db.execute(sql`
        update auth_identities set last_active_at = ${now.toISOString()}
        where id = ${identityId}`);
    },

    // Conditional on security_version (plan 4.3): a rehash of the old
    // password cannot land after a reset bumped the version.
    async updatePasswordHash(identityId, hash, expectedSecurityVersion) {
      const { rows } = await db.execute(sql`
        update auth_password_credentials set hash = ${hash}, updated_at = now()
        where identity_id = ${identityId}
          and exists (
            select 1 from auth_identities
            where auth_identities.id = ${identityId}
              and auth_identities.security_version = ${expectedSecurityVersion}
          )
        returning identity_id`);
      return rows.length > 0;
    },

    async writeAudit(event) {
      await writeAudit(db, event);
    },
  };
}

export function createDrizzleOtpStore(db: Db): OtpStore {
  return {
    async reserveSend(scope, keyHmac, windowStart, cap) {
      const { rows } = await db.execute(sql`
        insert into auth_throttle (id, scope, key_hmac, window_start, count)
        values (${uuidv7()}, ${scope}, ${keyHmac}, ${windowStart.toISOString()}, 1)
        on conflict (scope, key_hmac, window_start)
        do update set count = auth_throttle.count + 1
        where auth_throttle.count < ${cap}
        returning count`);
      return rows.length > 0;
    },

    async releaseSend(scope, keyHmac, windowStart) {
      await db.execute(sql`
        update auth_throttle set count = greatest(count - 1, 0)
        where scope = ${scope} and key_hmac = ${keyHmac}
          and window_start = ${windowStart.toISOString()}`);
    },

    async lastChallengeAt(identifierHmac, purpose) {
      const { rows } = await db.execute(sql`
        select created_at from auth_otp_challenges
        where identifier_hmac = ${identifierHmac} and purpose = ${purpose}
        order by created_at desc limit 1`);
      return rows[0] ? date((rows[0] as Row).created_at) : null;
    },

    // One transaction: close the pending row for this identifier and
    // purpose, then insert. The partial unique index makes a concurrent
    // send fail instead of creating two pending challenges.
    async createChallenge(input) {
      return db.transaction(async (tx) => {
        await tx.execute(sql`
          update auth_otp_challenges set consumed_at = ${input.now.toISOString()}
          where identifier_hmac = ${input.identifierHmac} and purpose = ${input.purpose}
            and verified_at is null and consumed_at is null`);
        const { rows } = await tx.execute(sql`
          insert into auth_otp_challenges (
            id, purpose, identifier_hmac, code_hmac, key_version, identity_id,
            session_id, max_attempts, expires_at, created_at
          ) values (
            ${input.id}, ${input.purpose}, ${input.identifierHmac}, ${input.codeHmac},
            ${input.keyVersion}, ${input.identityId}, ${input.sessionId},
            ${input.maxAttempts}, ${input.expiresAt.toISOString()},
            ${input.now.toISOString()}
          ) returning *`);
        return toChallenge(rows[0] as Row);
      });
    },

    async findChallenge(id) {
      const { rows } = await db.execute(sql`
        select * from auth_otp_challenges where id = ${id} limit 1`);
      return rows[0] ? toChallenge(rows[0] as Row) : null;
    },

    async incrementAttempts(id) {
      const { rows } = await db.execute(sql`
        update auth_otp_challenges set attempts = attempts + 1
        where id = ${id} returning attempts`);
      return rows[0] ? Number((rows[0] as Row).attempts) : 0;
    },

    // Conditional verified transition: exactly one concurrent verify
    // can move the row, so at most one proof is issued (D-AUTH-07).
    async markVerified(id, now) {
      const { rows } = await db.execute(sql`
        update auth_otp_challenges set verified_at = ${now.toISOString()}
        where id = ${id} and verified_at is null and consumed_at is null
        returning id`);
      return rows.length > 0;
    },

    async consumeChallenge(id, now) {
      await db.execute(sql`
        update auth_otp_challenges set consumed_at = ${now.toISOString()}
        where id = ${id} and consumed_at is null`);
    },

    // Binding is part of the statement, not a check before it.
    async consumeProof({ id, purpose, identityId, sessionId, now }) {
      const { rows } = await db.execute(sql`
        update auth_otp_challenges set consumed_at = ${now.toISOString()}
        where id = ${id} and verified_at is not null and consumed_at is null
          and purpose = ${purpose}
          and (${identityId}::uuid is null or identity_id = ${identityId}::uuid)
          and (${sessionId}::uuid is null or session_id = ${sessionId}::uuid)
        returning id`);
      return rows.length > 0;
    },

    async writeAudit(event) {
      await writeAudit(db, event);
    },
  };
}

export function createDrizzleSignUpStore(db: Db): SignUpStore {
  return {
    // One transaction: consume the proof conditionally, write the
    // account, and either commit both or roll the account writes back
    // to a savepoint while keeping the consume. The unique index on
    // (type, value_normalised) decides the duplicate race, not a
    // pre-check.
    async redeemSignUp(input: RedeemSignUpInput): Promise<RedeemSignUpOutcome> {
      return db.transaction(async (tx) => {
        const consumed = await tx.execute(sql`
          update auth_otp_challenges set consumed_at = ${input.now.toISOString()}
          where id = ${input.proof.challengeId}
            and verified_at is not null and consumed_at is null
            and purpose = ${input.proof.purpose}
            and identifier_hmac = ${input.proof.identifierHmac}
          returning id`);
        if (consumed.rows.length === 0) return { kind: "proof_invalid" };

        await tx.execute(sql`savepoint account`);
        try {
          const identityRows = await tx.execute(sql`
            insert into auth_identities (id, status, security_version, last_sign_in_at, last_active_at)
            values (${uuidv7()}, 'active', 1, ${input.now.toISOString()}, ${input.now.toISOString()})
            returning *`);
          const identity = toIdentity(identityRows.rows[0] as Row);

          const identifierRows = await tx.execute(sql`
            insert into auth_identity_identifiers (id, identity_id, type, value_normalised, is_primary, verified_at)
            values (${uuidv7()}, ${identity.id}, ${input.account.identifierType},
                    ${input.account.identifierNormalised}, true, ${input.now.toISOString()})
            on conflict (type, value_normalised) where tombstoned_until is null do nothing
            returning *`);
          if (identifierRows.rows.length === 0) throw new DuplicateIdentifier();

          await tx.execute(sql`
            insert into auth_password_credentials (identity_id, hash)
            values (${identity.id}, ${input.account.passwordHash})`);

          const sessionRows = await tx.execute(sql`
            insert into auth_sessions (id, identity_id, platform, authenticated_at, idle_expires_at, absolute_expires_at, ip, user_agent)
            values (${uuidv7()}, ${identity.id}, ${input.account.platform}, ${input.now.toISOString()},
                    ${input.account.idleExpiresAt.toISOString()},
                    ${input.account.absoluteExpiresAt.toISOString()},
                    ${input.account.ip}, ${input.account.userAgent})
            returning *`);
          const session = toSession(sessionRows.rows[0] as Row);

          await tx.execute(sql`
            insert into auth_refresh_tokens (id, session_id, parent_id, token_hash)
            values (${uuidv7()}, ${session.id}, null, ${input.account.refreshTokenHash})`);

          await tx.execute(sql`release savepoint account`);

          await writeAudit(tx as unknown as Db, {
            eventType: "auth.sign_up",
            outcome: "success",
            subjectIdentityId: identity.id,
            sessionId: session.id,
            keyVersion: input.audit.keyVersion,
            requestId: input.audit.requestId,
            ipAddress: input.account.ip,
            userAgent: input.account.userAgent,
            metadata: input.audit.metadata,
          });
          return { kind: "created", identity, session };
        } catch (error) {
          if (!(error instanceof DuplicateIdentifier)) throw error;
          await tx.execute(sql`rollback to savepoint account`);
          await writeAudit(tx as unknown as Db, {
            eventType: "auth.sign_up",
            outcome: "failure",
            keyVersion: input.audit.keyVersion,
            requestId: input.audit.requestId,
            ipAddress: input.account.ip,
            userAgent: input.account.userAgent,
            metadata: { ...input.audit.metadata, reason: "duplicate" },
          });
          return { kind: "duplicate" };
        }
      });
    },
  };
}

class DuplicateIdentifier extends Error {}
