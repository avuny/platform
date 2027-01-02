import { sql } from "drizzle-orm";
import { uuidv7 } from "../ids.js";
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

// L2: primary keys are app-generated UUIDv7 - the generator lives in ../ids.ts
// so the identifiers service can mint a decoy of the same version and format.
export { uuidv7 };
type Row = Record<string, unknown>;

const date = (v: unknown): Date | null => (v == null ? null : v instanceof Date ? v : new Date(String(v)));
const str = (v: unknown): string | null => (v == null ? null : String(v));

function toIdentity(r: Row): Identity {
  return {
    id: String(r.id),
    status: r.status as Identity["status"],
    securityVersion: Number(r.security_version),
    lastSignInAt: date(r.last_sign_in_at),
    // M1: last_active_at is in migration 0000 and is written on refresh
    // by touchLastActive below, so this reads the real column and is
    // null only before the first refresh.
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

// Canonical JSON: object keys sorted at every level. jsonb does not
// preserve key order, so a hash over the object as written would stop
// matching the row as soon as Postgres reordered the metadata keys.
function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
}

// Advisory lock key for the audit chain. Arbitrary but fixed: every
// append in every process takes the same key, which is the whole point.
const AUDIT_CHAIN_LOCK = 4_155_044_100_001;

async function writeAudit(db: Db, event: AuditEventInput): Promise<void> {
  // N2: the chain is linear, and every column of the row is bound into
  // it. Two properties, two mechanisms:
  //
  // - Linearity: the append runs inside a transaction holding a
  //   transaction-scoped advisory lock, so the predecessor is read by
  //   one writer at a time. Reading the predecessor without the lock
  //   let two concurrent writers take the same prev_hash and fork the
  //   chain, and a fork tip can then be deleted with nothing to notice
  //   (the earlier version of this function did exactly that).
  // - Coverage: the canonical string carries id and occurred_at as well
  //   as the payload, so editing a row's timestamp or replacing its id
  //   is detectable, not only editing the event fields.
  //
  // occurred_at is generated here and forced strictly forward when two
  // events land in the same millisecond, because the chain order has to
  // be a total order for verification to mean anything. The bump is one
  // millisecond, only on collision, and never applied to the event's own
  // clock reading otherwise.
  //
  // The chain is sha256 here because the audit port carries no key yet;
  // threading an HMAC key through it is LATER work and is named as such
  // on #166 rather than implied to be done.
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(${AUDIT_CHAIN_LOCK})`);
    const previous = await tx.execute(sql`
      select row_hash, occurred_at from auth_audit_events
      order by occurred_at desc, id desc limit 1`);
    const previousRow = previous.rows[0] as Row | undefined;
    const previousHash = previousRow ? String(previousRow.row_hash) : "";
    const previousAt = previousRow ? date(previousRow.occurred_at) : null;
    const nowMs = Date.now();
    const occurredAt = new Date(
      previousAt ? Math.max(nowMs, previousAt.getTime() + 1) : nowMs,
    ).toISOString();
    const id = uuidv7();
    const canonical = canonicalJson({
      id,
      occurredAt,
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
    await tx.execute(sql`
      insert into auth_audit_events (
        id, occurred_at, event_type, outcome, subject_identity_id, session_id,
        identifier_hmac, key_version, ip_address, user_agent, request_id,
        metadata, prev_hash, row_hash
      ) values (
        ${id}, ${occurredAt}::timestamptz, ${event.eventType}, ${event.outcome},
        ${event.subjectIdentityId ?? null}, ${event.sessionId ?? null},
        ${event.identifierHmac ?? null}, ${event.keyVersion ?? null},
        ${event.ipAddress ?? null}, ${event.userAgent ?? null},
        ${event.requestId ?? null}, ${canonicalJson(event.metadata ?? {})}::jsonb,
        ${previousHash},
        encode(sha256(convert_to(${previousHash} || ${canonical}, 'utf8')), 'hex')
      )`);
  });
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
          i.last_active_at as last_active_at, i.deleted_at as deleted_at
        from auth_identity_identifiers ident
        join auth_identities i on i.id = ident.identity_id
        where ident.type = ${type} and ident.value_normalised = ${valueNormalised}
          and ident.tombstoned_until is null
        order by ident.created_at desc, ident.id desc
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

    // S3: the identity's sessions, newest first. The cap is the caller's
    // (service-side) so the store stays a plain adapter.
    async listSessions({ identityId, currentSessionId, now, limit }) {
      // #230 review B4: the caller's session first, then live before
      // revoked/expired, then newest first with the id as a total-order
      // tiebreaker. `count(*) over ()` makes `truncated` exact without a
      // second round trip.
      const { rows } = await db.execute(sql`
        select *, count(*) over () as total_rows
        from auth_sessions where identity_id = ${identityId}
        order by
          (id = ${currentSessionId}) desc,
          (revoked_at is null and idle_expires_at > ${now} and absolute_expires_at > ${now}) desc,
          created_at desc,
          id desc
        limit ${limit}`);
      const total = rows.length === 0 ? 0 : Number((rows[0] as Row).total_rows ?? rows.length);
      return {
        sessions: rows.map((r) => toSession(r as Row)),
        truncated: total > rows.length,
      };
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
    async rotateRefreshToken({ presentedId, newTokenHash, now, expect, idleExpiresAt }) {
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
        // 6A sliding expiry, in the rotation's own transaction: the
        // window moves only for the caller that won the rotation, and
        // `least` keeps it inside the absolute expiry even if a caller
        // ever passes an unclamped value (the schema check would refuse
        // the write instead, which would lose the rotation).
        await tx.execute(sql`
          update auth_sessions
          set idle_expires_at = least(${idleExpiresAt.toISOString()}::timestamptz, absolute_expires_at)
          where id = ${String(presented.session_id)}`);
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

    // S3: revoke and audit in one transaction. The audit row is written
    // for the row this transaction actually changed, so a failure rolls
    // both back and a retry cannot audit the same revocation twice
    // (plan 4.1, D-AUTH-02).
    //
    // Guarantee (#230 review P2, cured by coordinator delta 210 and
    // narrowed after external review 8112782109): an id that belongs to
    // nobody and an id that belongs to another identity run the same
    // statements in the same order inside the same transaction, and the
    // API answers both with the same status, the same body bytes and the
    // same Fetch-visible headers. That, and
    // nothing more, is what `timing-oracle.test.ts` proves. It is not a
    // claim that the database does equal work: the foreign re-read returns
    // a row where the unknown one returns none, and lock waits, pool
    // checkout and row materialisation are invisible to a statement log.
    async revokeSessionAudited({ identityId, sessionId, reason, now, event }) {
      return db.transaction(async (tx) => {
        const { rows } = await tx.execute(sql`
          update auth_sessions set revoked_at = ${now.toISOString()}, revoke_reason = ${reason}
          where id = ${sessionId} and identity_id = ${identityId} and revoked_at is null
          returning id`);
        if (rows.length === 0) {
          const existing = await tx.execute(sql`
            select identity_id, revoked_at from auth_sessions where id = ${sessionId} limit 1`);
          const row = existing.rows[0] as Row | undefined;
          if (!row || String(row.identity_id) !== identityId) return "missing";
          return "already";
        }
        await writeAudit(tx as never, event);
        return "revoked";
      });
    },

    // S3: the same for every live session of an identity. The audited set
    // is the returned set, not a separate snapshot, so no session can be
    // revoked without its row and none can be audited twice.
    async revokeAllSessionsAudited({ identityId, reason, now, event }) {
      return db.transaction(async (tx) => {
        const { rows } = await tx.execute(sql`
          update auth_sessions set revoked_at = ${now.toISOString()}, revoke_reason = ${reason}
          where identity_id = ${identityId} and revoked_at is null
          returning id`);
        for (const row of rows) {
          await writeAudit(tx as never, { ...event, sessionId: String((row as Row).id) });
        }
        return rows.length;
      });
    },

    // S3 criterion: the last verified identifier cannot be removed under
    // parallel requests. Two mechanisms, because one is not enough:
    //
    // - The per-identity advisory lock serialises the decision. Without
    //   it, two concurrent removals of two identifiers each read a count
    //   of two under READ COMMITTED and both delete, leaving none - the
    //   classic lost update, and exactly what the criterion forbids.
    // - The delete is still conditional on the id and the identity, so a
    //   row that vanished between the read and the delete answers
    //   "missing" rather than being audited as removed.
    //
    // The audit row is written in the same transaction as the delete, so
    // a failed audit cannot leave a removal with no evidence, and an
    // unverified identifier can still be removed when it is the last one
    // - it is not a sign-in method, so the rule does not reach it.
    async removeIdentifierGuarded({ identityId, identifierId, event, proof, now }) {
      try {
        return await db.transaction(async (tx) => {
        await tx.execute(sql`
          select pg_advisory_xact_lock(hashtextextended(${"identifier:" + identityId}, 0))`);
        const target = await tx.execute(sql`
          select verified_at, is_primary from auth_identity_identifiers
          where id = ${identifierId} and identity_id = ${identityId} limit 1`);
        const row = target.rows[0] as Row | undefined;
        if (!row) return "missing";
        // Conservative default for review finding 4 (main, 09:08 EET 30 Dec):
        // removing the primary leaves the identity with no primary, and there
        // is no promote rule to give it one, so the removal is refused with the
        // same answer the last-method rule gives. Refusing is the reversible
        // direction: a promote flow can loosen this later, while a primary-less
        // identity cannot be undone from the UI. Decided before the proof is
        // spent, so the refusal leaves the proof usable.
        if (row.is_primary) return "last";
        if (row.verified_at !== null) {
          const live = await tx.execute(sql`
            select count(*)::int as live from auth_identity_identifiers
            where identity_id = ${identityId} and verified_at is not null
              and tombstoned_until is null`);
          const liveCount = Number((live.rows[0] as Row).live ?? 0);
          if (liveCount <= 1) return "last";
        }
        // Plan 4.4: spend the re-auth proof here, after every refusal that
        // must leave it usable and before the write. One statement, so two
        // concurrent removals holding the same proof cannot both consume it.
        const consumed = await tx.execute(sql`
          update auth_otp_challenges set consumed_at = ${now.toISOString()}
          where id = ${proof.challengeId}
            and verified_at is not null and consumed_at is null
            and purpose = ${proof.purpose}
            and identifier_hmac = ${proof.identifierHmac}
          returning id`);
        if (consumed.rows.length === 0) throw new Refused("proof_invalid");
        const deleted = await tx.execute(sql`
          delete from auth_identity_identifiers
          where id = ${identifierId} and identity_id = ${identityId}
          returning id`);
        if (deleted.rows.length === 0) throw new Refused("missing");
        await writeAudit(tx as never, event);
        return "removed";
        });
      } catch (error) {
        if (
          error instanceof Refused &&
          (error.outcome === "missing" || error.outcome === "proof_invalid")
        ) {
          return error.outcome;
        }
        throw error;
      }
    },

    // S3 criterion: adding a sign-in method is a sensitive action, so the
    // re-auth proof is spent in the same transaction as the insert, after the
    // duplicate refusal and before the write - the ordering the guarded
    // removal uses, so a refusal leaves the proof usable.
    //
    // The insert is the duplicate check. The partial unique index on
    // (type, value_normalised) is what decides it, so two concurrent adds of
    // one value cannot both land, and "on conflict do nothing" turns the
    // loser into "duplicate" instead of a raw unique violation surfacing as a
    // 500. The index is partial on tombstoned_until, so an erased
    // identifier's value is claimable again.
    //
    // The row is inserted unverified and never primary: owner-approved policy,
    // the register at #420 comment 8253385924 section 3B. Nothing can sign in
    // or reset through it until a verify step sets verified_at.
    async addIdentifierGuarded({ identityId, sessionId, expectedSecurityVersion, type, valueNormalised, event, duplicateEvent, proof, now }) {
      try {
        return await db.transaction(async (tx) => {
          await tx.execute(sql`
            select pg_advisory_xact_lock(hashtextextended(${"identifier:" + identityId}, 0))`);
          // Review 1 at 978f720f: authorisation happened before this
          // transaction, so it is re-checked inside it. A sign-out-all, a reset,
          // a password change or a suspension landing between the two makes this
          // request write nothing - no row, no proof spend, no audit.
          // The identity row first, then the session row, both FOR UPDATE: the
          // same order the reset path takes them, so a concurrent sign-out-all,
          // reset, password change or suspension is ordered against this
          // transaction instead of slipping between the read and the write.
          // Without the locks this was a plain SELECT, and a revocation that
          // committed a moment later still let the add spend its proof and
          // commit a new sign-in method (review F1 at 4e40b6ea). PostgreSQL
          // re-evaluates the WHERE after the lock is granted, so a row revoked
          // while this waited no longer matches.
          const identityLocked = await tx.execute(sql`
            select id from auth_identities
            where id = ${identityId} and status = 'active'
              and security_version = ${expectedSecurityVersion}
            for update`);
          if (identityLocked.rows.length === 0) throw new Refused("session_dead");
          const sessionLocked = await tx.execute(sql`
            select id from auth_sessions
            where id = ${sessionId} and identity_id = ${identityId}
              and revoked_at is null
              and idle_expires_at > ${now.toISOString()}
              and absolute_expires_at > ${now.toISOString()}
            for update`);
          if (sessionLocked.rows.length === 0) throw new Refused("session_dead");
          // Plan 4.5: at most four identifiers per identity. Counted under the
          // same lock as the insert and before the proof is spent, so the
          // refusal changes nothing and two adds cannot race past it.
          const live = await tx.execute(sql`
            select count(*)::int as live from auth_identity_identifiers
            where identity_id = ${identityId} and tombstoned_until is null`);
          if (Number((live.rows[0] as Row).live ?? 0) >= 4) throw new Refused("limit");
          // Plan 4.4: the proof is spent before the insert on every path that
          // reaches the write, so a duplicate costs the caller its proof exactly
          // as a success does. Leaving it unspent was itself the oracle: replay
          // it on a free value and the 201 says the first value was taken
          // (review P1 at 2daffd5d). No pre-read above this: the insert and the
          // partial unique index decide a duplicate, not a lookup.
          const consumed = await tx.execute(sql`
            update auth_otp_challenges set consumed_at = ${now.toISOString()}
            where id = ${proof.challengeId}
              and verified_at is not null and consumed_at is null
              and purpose = ${proof.purpose}
              and identifier_hmac = ${proof.identifierHmac}
            returning id`);
          if (consumed.rows.length === 0) throw new Refused("proof_invalid");
          // The id is app-generated (L2) and the column has no default, so
          // omitting it fails on the real schema with 23502 - the add route could
          // not insert at all. The memory twin generated one and hid it; the
          // Postgres case in race.test.ts is what caught it (job 163759259267).
          const inserted = await tx.execute(sql`
            insert into auth_identity_identifiers
              (id, identity_id, type, value_normalised, is_primary, verified_at, created_at)
            values (${uuidv7()}, ${identityId}, ${type}, ${valueNormalised}, false, null, ${now.toISOString()})
            on conflict do nothing
            returning id`);
          if (inserted.rows.length === 0) {
            // No throw: the consume above and this audit must commit together,
            // or the caller receives the decoy 201 while the record of why it
            // was a duplicate vanishes with the rollback (review P2-b: two
            // identities adding one value, whose locks are per identity).
            await writeAudit(tx as never, duplicateEvent);
            return { outcome: "duplicate" as const };
          }
          await writeAudit(tx as never, event);
          return {
            outcome: "added" as const,
            identifierId: String((inserted.rows[0] as Row).id),
          };
        });
      } catch (error) {
        if (
          error instanceof Refused &&
          (error.outcome === "proof_invalid" || error.outcome === "limit" || error.outcome === "session_dead")
        ) {
          return { outcome: error.outcome };
        }
        throw error;
      }
    },

    // S3 set-primary (issue #12). One transaction, and the swap is two
    // statements: the partial unique index on (identity_id) where is_primary
    // allows one primary row, and PostgreSQL enforces it per statement, so the
    // current primary has to be unset before the target is set.
    //
    // The advisory lock is the same key the add and the removal take, because
    // all three mutate one identity's identifier set: a promotion racing an add
    // or a removal is serialised against them rather than interleaved.
    async setPrimaryIdentifierGuarded({ identityId, sessionId, expectedSecurityVersion, identifierId, event, proof, now }) {
      try {
        return await db.transaction(async (tx) => {
          await tx.execute(sql`
            select pg_advisory_xact_lock(hashtextextended(${"identifier:" + identityId}, 0))`);
          const identityLocked = await tx.execute(sql`
            select id from auth_identities
            where id = ${identityId} and status = 'active'
              and security_version = ${expectedSecurityVersion}
            for update`);
          if (identityLocked.rows.length === 0) throw new Refused("session_dead");
          const sessionLocked = await tx.execute(sql`
            select id from auth_sessions
            where id = ${sessionId} and identity_id = ${identityId}
              and revoked_at is null
              and idle_expires_at > ${now.toISOString()}
              and absolute_expires_at > ${now.toISOString()}
            for update`);
          if (sessionLocked.rows.length === 0) throw new Refused("session_dead");
          const target = await tx.execute(sql`
            select id, is_primary, verified_at from auth_identity_identifiers
            where id = ${identifierId} and identity_id = ${identityId}
              and tombstoned_until is null
            limit 1`);
          const row = target.rows[0] as Row | undefined;
          if (!row) throw new Refused("missing");
          if (row.verified_at === null) throw new Refused("unverified");
          // Already primary: a success with no write, decided before the proof
          // is spent so a no-op does not cost the caller a proof.
          if (row.is_primary) return { outcome: "unchanged" as const };
          const consumed = await tx.execute(sql`
            update auth_otp_challenges set consumed_at = ${now.toISOString()}
            where id = ${proof.challengeId}
              and verified_at is not null and consumed_at is null
              and purpose = ${proof.purpose}
              and identifier_hmac = ${proof.identifierHmac}
            returning id`);
          if (consumed.rows.length === 0) throw new Refused("proof_invalid");
          await tx.execute(sql`
            update auth_identity_identifiers set is_primary = false
            where identity_id = ${identityId} and is_primary
              and tombstoned_until is null`);
          const promoted = await tx.execute(sql`
            update auth_identity_identifiers set is_primary = true
            where id = ${identifierId} and identity_id = ${identityId}
              and verified_at is not null and tombstoned_until is null
            returning id`);
          if (promoted.rows.length === 0) throw new Refused("missing");
          await writeAudit(tx as never, event);
          return { outcome: "promoted" as const };
        });
      } catch (error) {
        if (
          error instanceof Refused &&
          (error.outcome === "missing" || error.outcome === "unverified" ||
            error.outcome === "proof_invalid" || error.outcome === "session_dead")
        ) {
          return { outcome: error.outcome };
        }
        throw error;
      }
    },

    // S3 usernames (issue #12). Same lock order as the add, the removal and the
    // promotion - advisory lock on the identity's identifier set, then the
    // identity row, then the session row - so a username change is ordered
    // against a sign-out-all, a reset, a password change or a suspension
    // instead of slipping between them.
    //
    // The duplicate is decided by the conditional update, not by a pre-read: a
    // taken value leaves the row untouched and the caller is answered as a
    // success, with the truth recorded in the audit row. The proof is spent
    // before that decision on both paths, because an unspent proof here would
    // itself say "taken".
    async changeUsernameGuarded({ identityId, sessionId, expectedSecurityVersion, valueNormalised, event, duplicateEvent, proof, now }) {
      try {
        return await db.transaction(async (tx) => {
          await tx.execute(sql`
            select pg_advisory_xact_lock(hashtextextended(${"identifier:" + identityId}, 0))`);
          const identityLocked = await tx.execute(sql`
            select id from auth_identities
            where id = ${identityId} and status = 'active'
              and security_version = ${expectedSecurityVersion}
            for update`);
          if (identityLocked.rows.length === 0) throw new Refused("session_dead");
          const sessionLocked = await tx.execute(sql`
            select id from auth_sessions
            where id = ${sessionId} and identity_id = ${identityId}
              and revoked_at is null
              and idle_expires_at > ${now.toISOString()}
              and absolute_expires_at > ${now.toISOString()}
            for update`);
          if (sessionLocked.rows.length === 0) throw new Refused("session_dead");
          const existing = await tx.execute(sql`
            select id, value_normalised, is_primary from auth_identity_identifiers
            where identity_id = ${identityId} and type = 'username'
              and tombstoned_until is null
            limit 1`);
          const row = existing.rows[0] as Row | undefined;
          if (!row) throw new Refused("missing");
          // A primary username is refused rather than demoted: the schema
          // requires a primary to be verified and this write stores the new
          // value unverified, so demoting silently would guess the wrong way.
          if (row.is_primary) throw new Refused("primary");
          if (String(row.value_normalised) === valueNormalised) {
            return { outcome: "unchanged" as const };
          }
          const consumed = await tx.execute(sql`
            update auth_otp_challenges set consumed_at = ${now.toISOString()}
            where id = ${proof.challengeId}
              and verified_at is not null and consumed_at is null
              and purpose = ${proof.purpose}
              and identifier_hmac = ${proof.identifierHmac}
            returning id`);
          if (consumed.rows.length === 0) throw new Refused("proof_invalid");
          // The new value is stored unverified: the conservative default the
          // port states, and the line a verification ruling would change.
          const updated = await tx.execute(sql`
            update auth_identity_identifiers
            set value_normalised = ${valueNormalised}, verified_at = null
            where id = ${String(row.id)} and identity_id = ${identityId}
              and not exists (
                select 1 from auth_identity_identifiers other
                where other.type = 'username'
                  and other.value_normalised = ${valueNormalised}
                  and other.id <> ${String(row.id)}
                  and other.tombstoned_until is null
              )
            returning id`);
          if (updated.rows.length === 0) {
            // No throw: the consume above and this audit must commit together,
            // or the caller's proof vanishes with the rollback and the response
            // says nothing happened (the same shape the add path uses).
            await writeAudit(tx as never, duplicateEvent);
            return { outcome: "duplicate" as const };
          }
          await writeAudit(tx as never, event);
          return { outcome: "changed" as const };
        });
      } catch (error) {
        if (
          error instanceof Refused &&
          (error.outcome === "missing" || error.outcome === "primary" ||
            error.outcome === "proof_invalid" || error.outcome === "session_dead")
        ) {
          return { outcome: error.outcome };
        }
        throw error;
      }
    },

    // S3 criterion 1: the password write and the revocation of every
    // other session are one transaction, and the whole thing is
    // conditional on the security version the caller was authorised
    // against. The version bump is the first statement, so two concurrent
    // changes cannot both proceed: the loser's bump matches no row and it
    // returns "version_conflict" having written nothing - no password, no
    // revocation, no audit. A version that moved for any other reason (a
    // reset, a suspension) is refused the same way.
    //
    // The caller's own session is kept: changing a password should not
    // sign the person out of the device they are holding.
    async changePasswordRevokingOthers({
      identityId, expectedSecurityVersion, hash, keepSessionId, now, event,
    }) {
      return db.transaction(async (tx) => {
        // The caller's session must still be live: if it was revoked (a
        // sign-out-all, a suspension, another device) after the request
        // was authorised, this request has no live caller to keep and must
        // write nothing.
        const keep = await tx.execute(sql`
          select id from auth_sessions
          where id = ${keepSessionId} and identity_id = ${identityId}
            and revoked_at is null
            and idle_expires_at > ${now.toISOString()}
            and absolute_expires_at > ${now.toISOString()}
          limit 1`);
        if (keep.rows.length === 0) return "session_dead";
        // The bump is conditional on the version the caller was authorised
        // against AND on the identity still being active. Suspension moves
        // the version too (setIdentityStatus), so the version alone would
        // catch that race; the status condition stays as the second,
        // independent check, because a status written by any other path
        // would not move it.
        const bumped = await tx.execute(sql`
          update auth_identities set security_version = security_version + 1
          where id = ${identityId} and security_version = ${expectedSecurityVersion}
            and status = 'active'
          returning security_version`);
        if (bumped.rows.length === 0) return "version_conflict";
        await tx.execute(sql`
          insert into auth_password_credentials (identity_id, hash, updated_at)
          values (${identityId}, ${hash}, ${now.toISOString()})
          on conflict (identity_id) do update
            set hash = excluded.hash, updated_at = excluded.updated_at`);
        const revoked = await tx.execute(sql`
          update auth_sessions set revoked_at = ${now.toISOString()},
            revoke_reason = 'password_changed'
          where identity_id = ${identityId} and revoked_at is null
            and id <> ${keepSessionId}
          returning id`);
        await writeAudit(tx as never, {
          ...event,
          metadata: { ...(event.metadata ?? {}), revokedSessions: revoked.rows.length },
        });
        return { revoked: revoked.rows.length };
      });
    },

    // S3 criterion 1, the reset half. The version bump is the first write,
    // so two resets, or a reset racing a change, cannot both proceed: the
    // loser matches no row and returns "version_conflict" having written
    // nothing. Every session of the identity is revoked, including the
    // caller's, because a reset is what an owner does when the password is
    // gone and a surviving session would be exactly what an attacker with
    // the old password keeps.
    async resetPasswordRevokingAll({
      identityId, expectedSecurityVersion, hash, now, event, proof,
    }) {
      try {
        return await db.transaction(async (tx) => {
        // Plan 4.4: the proof is spent in this transaction, but only after
        // the version conflict is decided - a conflict must leave the proof
        // usable, and returning from this callback would COMMIT a consume
        // taken before it. The row is locked so the check and the bump below
        // cannot interleave with a concurrent change.
        const current = await tx.execute(sql`
          select status, security_version from auth_identities
          where id = ${identityId} for update`);
        const held = current.rows[0] as Row | undefined;
        if (
          !held || held.status !== "active" ||
          Number(held.security_version) !== expectedSecurityVersion
        ) {
          throw new Refused("version_conflict");
        }
        const consumed = await tx.execute(sql`
          update auth_otp_challenges set consumed_at = ${now.toISOString()}
          where id = ${proof.challengeId}
            and verified_at is not null and consumed_at is null
            and purpose = ${proof.purpose}
            and identifier_hmac = ${proof.identifierHmac}
          returning id`);
        if (consumed.rows.length === 0) throw new Refused("proof_invalid");
        const bumped = await tx.execute(sql`
          update auth_identities set security_version = security_version + 1
          where id = ${identityId} and security_version = ${expectedSecurityVersion}
            and status = 'active'
          returning security_version`);
        if (bumped.rows.length === 0) throw new Refused("version_conflict");
        await tx.execute(sql`
          insert into auth_password_credentials (identity_id, hash, updated_at)
          values (${identityId}, ${hash}, ${now.toISOString()})
          on conflict (identity_id) do update
            set hash = excluded.hash, updated_at = excluded.updated_at`);
        const revoked = await tx.execute(sql`
          update auth_sessions set revoked_at = ${now.toISOString()},
            revoke_reason = 'password_reset'
          where identity_id = ${identityId} and revoked_at is null
          returning id`);
        await writeAudit(tx as never, {
          ...event,
          metadata: { ...(event.metadata ?? {}), revokedSessions: revoked.rows.length },
        });
        return { revoked: revoked.rows.length };
        });
      } catch (error) {
        if (
          error instanceof Refused &&
          (error.outcome === "version_conflict" || error.outcome === "proof_invalid")
        ) {
          return error.outcome;
        }
        throw error;
      }
    },

    // The version moves with the status, which is the invariant the twin
    // already held and this store did not: plan 4.3 lists suspension and
    // deletion alongside a reset as things that invalidate a credential
    // decision taken before them. Without the bump a suspension only
    // stopped a password change through the separate status condition, so
    // the two mechanisms could disagree - and the twin, which bumped, could
    // not catch the store's condition being removed. One mechanism now.
    async setIdentityStatus(identityId, status, now) {
      const { rows } = await db.execute(sql`
        update auth_identities set status = ${status},
          security_version = security_version + 1,
          deleted_at = case when ${status} = 'deleted' then ${now.toISOString()}::timestamptz else deleted_at end
        where id = ${identityId} returning *`);
      return rows[0] ? toIdentity(rows[0] as Row) : null;
    },

    async touchLastSignIn(identityId, now) {
      await db.execute(sql`
        update auth_identities set last_sign_in_at = ${now.toISOString()}
        where id = ${identityId}`);
    },

    // Books updateUserLastActive on refresh. The column is in migration
    // 0000 (M1): the approved draft omitted it while this port, the
    // service's refresh path, the memory store and books all assumed it,
    // and the amendment put it back. The service wraps this call in
    // .catch(() => undefined), which is exactly why it must be a real
    // write and not a silent no-op.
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

    // One transaction: take the identifier-and-purpose lock, re-check the
    // cooldown under it, close the pending row, insert. The lock is what
    // makes the cooldown atomic (plan 4.4): two sends that arrive together
    // are serialised, the loser sees the winner's row and answers
    // `too_soon` exactly as a sequential second click does, and no insert
    // can race into the partial unique index. No retry - a write is never
    // re-attempted (plan 4.1), and books lets the concurrent race fail by
    // design rather than re-running the insert.
    async createChallenge(input) {
      return db.transaction(async (tx) => {
        // Advisory transaction lock, keyed on the identifier and purpose:
        // released by the commit or rollback, so no lock can leak.
        await tx.execute(sql`
          select pg_advisory_xact_lock(hashtextextended(${"otp:" + input.identifierHmac + ":" + input.purpose}, 0))`);
        if (input.cooldownSeconds > 0) {
          const last = await tx.execute(sql`
            select created_at from auth_otp_challenges
            where identifier_hmac = ${input.identifierHmac} and purpose = ${input.purpose}
            order by created_at desc limit 1`);
          if (last.rows.length > 0) {
            const lastAt = date((last.rows[0] as Row).created_at);
            if (lastAt && input.now.getTime() - lastAt.getTime() < input.cooldownSeconds * 1000) {
              return { kind: "too_soon", lastChallengeAt: lastAt } as const;
            }
          }
        }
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
        return { kind: "created", challenge: toChallenge(rows[0] as Row) } as const;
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

    // Binding is part of the statement, not a check before it (#412):
    // identity_id must equal the presented identity, so an unbound or
    // cross-identity spend matches no row, and session_id must match
    // exactly (IS NOT DISTINCT FROM), so omitting the session cannot
    // spend a session-bound challenge. Re-auth fails closed (plan
    // 4.4): a REAUTHENTICATE row with no stored session matches no
    // spend, not even a sessionless one - null/null is preserved
    // only for purposes that permit no session binding.
    async consumeProof({ id, purpose, identityId, sessionId, now }) {
      const { rows } = await db.execute(sql`
        update auth_otp_challenges set consumed_at = ${now.toISOString()}
        where id = ${id} and verified_at is not null and consumed_at is null
          and purpose = ${purpose}
          and identity_id = ${identityId}::uuid
          and session_id is not distinct from ${sessionId}::uuid
          and (purpose <> 'REAUTHENTICATE' or session_id is not null)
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

/**
 * A refusal raised inside a store transaction so that the transaction ROLLS
 * BACK. Drizzle commits whatever the callback returned, so a refusal taken
 * after a write - or after a proof consume - has to throw to leave the
 * database untouched, and the caller maps the sentinel to its outcome.
 */
class Refused extends Error {
  constructor(readonly outcome: "version_conflict" | "proof_invalid" | "missing" | "limit" | "session_dead" | "unverified" | "primary") {
    super(outcome);
  }
}

