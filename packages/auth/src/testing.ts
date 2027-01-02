import { randomUUID } from "node:crypto";
import { uuidv7 } from "./ids.js";
import type { AuthStore } from "./ports.js";
import type {
  AuditEventInput, Identity, IdentifierRecord, RefreshTokenRecord, SessionRecord,
} from "./types.js";

// In-memory store for tests only (plan 5.1 ./testing). Production
// uses ./drizzle against real Postgres; race proof runs there.
// OTP/sign-up memory stores re-exported here (coordinator routing
// 8027748805) so a composition root's tests and the OpenAPI snapshot
// stub reach every test double through this one entry. Note the
// sign-up store takes the OTP store's challenge map: wiring must
// share one map instance, as production shares one database.
export { createMemoryDelivery, createMemoryOtpStore } from "./otp/testing.js";
export { createMemorySignUpStore } from "./signup/testing.js";
export function createMemoryAuthStore(deps: {
  /**
   * Shared identity/session rows. In production the auth and sign-up
   * stores are the same database, so a session minted by sign-up is
   * readable by requireAuth/`/auth/me`; passing the sign-up store's
   * maps here is what keeps that true in tests (issue #83).
   */
  identities?: Map<string, Identity>;
  sessions?: Map<string, SessionRecord>;
  /**
   * Shared identifier/password rows, same one-database argument:
   * passing the sign-up store's collections here is what makes
   * sign-in after sign-up provable in tests (issue #83).
   */
  identifiers?: IdentifierRecord[];
  passwords?: Map<string, string>;
  /**
   * Shared refresh-token rows, same one-database argument: passing
   * the sign-up store's map here is what makes refresh after
   * sign-up provable in tests (issue #83).
   */
  refreshTokens?: Map<string, RefreshTokenRecord>;
  /**
   * The OTP challenge map, same one-database argument: the reset and
   * removal paths spend a proof, and in production that spend is an
   * UPDATE on the challenge row in the same transaction as their writes.
   * Pass the OTP store's map so the twin can spend it too; without it the
   * twin has no challenges and every proof reads as already spent.
   */
  challenges?: Map<string, import("./otp/ports.js").OtpChallengeRecord>;
} = {}) {
  const identities = deps.identities ?? new Map<string, Identity>();
  const identifiers = deps.identifiers ?? [];
  const passwords = deps.passwords ?? new Map<string, string>();
  const sessions = deps.sessions ?? new Map<string, SessionRecord>();
  const refreshTokens = deps.refreshTokens ?? new Map<string, RefreshTokenRecord>();
  const challenges = deps.challenges;
  /**
   * The twin of the store's conditional consume (plan 4.4): true only for
   * the call that finds a verified, unspent row whose purpose and
   * identifier binding match. Absent map means no proof can be spent, which
   * fails closed - a caller that forgot to wire it gets a refusal, never a
   * silent free pass.
   */
  const consumeProof = (proof: import("./ports.js").ProofConsume, at: Date) => {
    const row = challenges?.get(proof.challengeId);
    if (
      !row || !row.verifiedAt || row.consumedAt ||
      row.purpose !== proof.purpose || row.identifierHmac !== proof.identifierHmac
    ) {
      return false;
    }
    row.consumedAt = at;
    return true;
  };
  const throttle = new Map<string, number>();
  const audit: AuditEventInput[] = [];
  const tKey = (scope: string, key: string, ws: Date) => `${scope}:${key}:${ws.getTime()}`;
  // Postgres enforces `auth_refresh_tokens_token_hash_uidx`; a hash
  // conflict is not a typed port result, so the drizzle inserts throw
  // and their transactions roll back (issue #364, same class as #361).
  // Mirror that: throw before any write, leaving no partial state.
  const assertRefreshHashUnique = (tokenHash: string) => {
    if ([...refreshTokens.values()].some((t) => t.tokenHash === tokenHash)) {
      throw new Error(
        'duplicate key value violates unique constraint ' +
          '"auth_refresh_tokens_token_hash_uidx"',
      );
    }
  };

  const store: AuthStore = {
    async findIdentifier(type, valueNormalised) {
      const identifier = identifiers.find(
        (i) => i.type === type && i.valueNormalised === valueNormalised,
      );
      if (!identifier) return null;
      const identity = identities.get(identifier.identityId);
      return identity ? { identifier, identity: { ...identity } } : null;
    },
    async getPasswordHash(id) { return passwords.get(id) ?? null; },
    async getIdentity(id) {
      const i = identities.get(id);
      return i ? { ...i } : null;
    },
    async reserveThrottle(scope, key, ws, cap) {
      const k = tKey(scope, key, ws);
      const count = throttle.get(k) ?? 0;
      if (count >= cap) return false;
      throttle.set(k, count + 1);
      return true;
    },
    async releaseThrottle(scope, key, ws) {
      const k = tKey(scope, key, ws);
      throttle.set(k, Math.max(0, (throttle.get(k) ?? 0) - 1));
    },
    async clearThrottle(scope, key) {
      for (const k of [...throttle.keys()]) {
        if (k.startsWith(`${scope}:${key}:`)) throttle.delete(k);
      }
    },
    async createSession(input) {
      const identity = identities.get(input.identityId);
      if (!identity || identity.status !== "active" ||
          identity.securityVersion !== input.expectedSecurityVersion) return null;
      assertRefreshHashUnique(input.refreshTokenHash);
      const session: SessionRecord = {
        id: randomUUID(), identityId: input.identityId, platform: input.platform,
        idleExpiresAt: input.idleExpiresAt, absoluteExpiresAt: input.absoluteExpiresAt,
        revokedAt: null, revokeReason: null, ip: input.ip,
        userAgent: input.userAgent, createdAt: new Date(),
      };
      sessions.set(session.id, session);
      const refreshToken: RefreshTokenRecord = {
        id: randomUUID(), sessionId: session.id, parentId: null,
        tokenHash: input.refreshTokenHash, usedAt: null, retiredAt: null,
        createdAt: new Date(),
      };
      refreshTokens.set(refreshToken.id, refreshToken);
      return { session: { ...session }, refreshToken: { ...refreshToken } };
    },
    async getSession(id) {
      const s = sessions.get(id);
      return s ? { ...s } : null;
    },
    async listSessions({ identityId, currentSessionId, now, limit }) {
      const isLive = (s: SessionRecord) =>
        s.revokedAt === null && s.idleExpiresAt > now && s.absoluteExpiresAt > now;
      const all = [...sessions.values()]
        .filter((s) => s.identityId === identityId)
        .sort((a, b) => {
          // Same order as the drizzle store: the caller's own session,
          // then live before dead, then newest first with the id as a
          // total-order tiebreaker.
          const mine = Number(b.id === currentSessionId) - Number(a.id === currentSessionId);
          if (mine !== 0) return mine;
          const live = Number(isLive(b)) - Number(isLive(a));
          if (live !== 0) return live;
          const byTime = b.createdAt.getTime() - a.createdAt.getTime();
          if (byTime !== 0) return byTime;
          return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
        });
      return {
        sessions: all.slice(0, limit).map((s) => ({ ...s })),
        truncated: all.length > limit,
      };
    },
    async findRefreshToken(tokenHash) {
      const t = [...refreshTokens.values()].find((r) => r.tokenHash === tokenHash);
      return t ? { ...t } : null;
    },
    async getRefreshToken(id) {
      const t = refreshTokens.get(id);
      return t ? { ...t } : null;
    },
    async findRefreshTokenByParent(parentId) {
      const t = [...refreshTokens.values()]
        .filter((r) => r.parentId === parentId)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
      return t ? { ...t } : null;
    },
    async rotateRefreshToken({ presentedId, newTokenHash, now, expect: expectation, idleExpiresAt }) {
      const presented = refreshTokens.get(presentedId);
      // Conditional on the presented row being in the expected state, in
      // one synchronous step: a second rotation of one token loses and
      // returns null, which the service reads as reuse (plan 4.3).
      if (!presented || presented.retiredAt) return null;
      const isUsed = Boolean(presented.usedAt);
      if (expectation === "current" && isUsed) return null;
      if (expectation === "used" && !isUsed) return null;
      assertRefreshHashUnique(newTokenHash);
      if (!isUsed) presented.usedAt = now;
      // 6A sliding expiry: the rotation moves the session's idle window,
      // which the service has already clamped to the absolute expiry.
      const session = sessions.get(presented.sessionId);
      if (session) session.idleExpiresAt = idleExpiresAt;
      const next: RefreshTokenRecord = {
        id: randomUUID(), sessionId: presented.sessionId, parentId: presentedId,
        tokenHash: newTokenHash, usedAt: null, retiredAt: null, createdAt: now,
      };
      refreshTokens.set(next.id, next);
      return { ...next };
    },
    async retireRefreshToken(id, now) {
      const t = refreshTokens.get(id);
      if (!t || t.retiredAt) return false;
      t.retiredAt = now;
      return true;
    },
    async revokeSession(sessionId, reason, now) {
      const s = sessions.get(sessionId);
      if (s && !s.revokedAt) { s.revokedAt = now; s.revokeReason = reason; }
    },
    async revokeAllSessions(identityId, reason, now) {
      let n = 0;
      for (const s of sessions.values()) {
        if (s.identityId === identityId && !s.revokedAt) {
          s.revokedAt = now; s.revokeReason = reason; n++;
        }
      }
      return n;
    },
    // S3: audit and revoke together. The audit rows are pushed before the
    // revocation and a throwing sink aborts the whole call, which is the
    // in-memory shape of the transaction the drizzle adapter runs.
    async revokeSessionAudited({ identityId, sessionId, reason, now, event }) {
      const session = sessions.get(sessionId);
      if (!session || session.identityId !== identityId) return "missing";
      if (session.revokedAt) return "already";
      audit.push(event);
      session.revokedAt = now;
      session.revokeReason = reason;
      return "revoked";
    },
    async revokeAllSessionsAudited({ identityId, reason, now, event }) {
      const live = [...sessions.values()]
        .filter((s) => s.identityId === identityId && !s.revokedAt);
      for (const session of live) {
        audit.push({ ...event, sessionId: session.id });
      }
      for (const session of live) {
        session.revokedAt = now;
        session.revokeReason = reason;
      }
      return live.length;
    },
    // S3 usernames (issue #12): the in-memory twin of the guarded change.
    // The conservative default the port states: the new value is stored
    // unverified, and a primary username is refused rather than demoted.
    async changeUsernameGuarded({ identityId, sessionId, expectedSecurityVersion, valueNormalised, event, duplicateEvent, proof, now }) {
      const session = sessions.get(sessionId);
      const identity = identities.get(identityId);
      if (
        !session || session.identityId !== identityId || session.revokedAt ||
        session.idleExpiresAt <= now || session.absoluteExpiresAt <= now ||
        !identity || identity.status !== "active" ||
        identity.securityVersion !== expectedSecurityVersion
      ) {
        return { outcome: "session_dead" };
      }
      const row = identifiers.find((i) => i.identityId === identityId && i.type === "username");
      if (!row) return { outcome: "missing" };
      if (row.isPrimary) return { outcome: "primary" };
      if (row.valueNormalised === valueNormalised) return { outcome: "unchanged" };
      // Spent before the write on both paths, so a taken value costs the caller
      // its proof exactly as a change does (the same rule the add follows).
      if (!consumeProof(proof, now)) return { outcome: "proof_invalid" };
      const clash = identifiers.find(
        (i) => i.type === "username" && i.valueNormalised === valueNormalised && i.id !== row.id,
      );
      if (clash) {
        audit.push(duplicateEvent);
        return { outcome: "duplicate" };
      }
      row.valueNormalised = valueNormalised;
      row.verifiedAt = null;
      audit.push(event);
      return { outcome: "changed" };
    },
    // S3 set-primary (issue #12): the in-memory twin of the guarded
    // promotion. Synchronous, so the two writes and the proof spend cannot
    // interleave; the drizzle twin gets the same guarantee from the
    // transaction and the per-identity advisory lock.
    async setPrimaryIdentifierGuarded({ identityId, sessionId, expectedSecurityVersion, identifierId, event, proof, now }) {
      const session = sessions.get(sessionId);
      const identity = identities.get(identityId);
      if (
        !session || session.identityId !== identityId || session.revokedAt ||
        session.idleExpiresAt <= now || session.absoluteExpiresAt <= now ||
        !identity || identity.status !== "active" ||
        identity.securityVersion !== expectedSecurityVersion
      ) {
        return { outcome: "session_dead" };
      }
      const target = identifiers.find(
        (i) => i.id === identifierId && i.identityId === identityId,
      );
      // Refusals that change nothing come before the proof spend, so they
      // leave it usable - the ordering the guarded add and removal use.
      if (!target) return { outcome: "missing" };
      // The schema refuses an unverified primary (`not is_primary or
      // verified_at is not null`), and the twin refuses it in the same place
      // rather than letting the write fail as a constraint error.
      if (!target.verifiedAt) return { outcome: "unverified" };
      if (target.isPrimary) return { outcome: "unchanged" };
      if (!consumeProof(proof, now)) return { outcome: "proof_invalid" };
      for (const identifier of identifiers) {
        if (identifier.identityId === identityId) identifier.isPrimary = false;
      }
      target.isPrimary = true;
      audit.push(event);
      return { outcome: "promoted" };
    },
    // S3: the in-memory twin of the guarded removal. It is synchronous, so
    // the count and the delete cannot interleave and the parallel case the
    // race suite exercises cannot arise here - which is why the proof of
    // the guard lives in the drizzle race suite, not in this file.
    async removeIdentifierGuarded({ identityId, identifierId, event, proof, now }) {
      const index = identifiers.findIndex(
        (i) => i.id === identifierId && i.identityId === identityId,
      );
      if (index === -1) return "missing";
      const target = identifiers[index];
      // Review finding 4: no promote rule exists, so the primary is refused
      // with the last-method answer rather than left absent (see the drizzle
      // twin for why refusing is the reversible direction).
      if (target.isPrimary) return "last";
      if (target.verifiedAt) {
        const live = identifiers.filter(
          (i) => i.identityId === identityId && i.verifiedAt !== null,
        );
        if (live.length <= 1) return "last";
      }
      // Refusals above change nothing, so they must not spend the proof.
      // The spend comes here, before the write, and a proof that was
      // already spent answers the same as a forged one.
      if (!consumeProof(proof, now)) return "proof_invalid";
      audit.push(event);
      identifiers.splice(index, 1);
      return "removed";
    },
    // S3: the in-memory twin of the guarded add. Synchronous, so the duplicate
    // check and the insert cannot interleave; the drizzle twin gets the same
    // guarantee from the partial unique index instead.
    async addIdentifierGuarded({ identityId, sessionId, expectedSecurityVersion, type, valueNormalised, event, duplicateEvent, proof, now }) {
      // The twin of the transactional authorisation re-check: the session must
      // still be live for this identity and the identity still active at the
      // version the caller was authorised against (review 1 at 978f720f).
      const session = sessions.get(sessionId);
      const identity = identities.get(identityId);
      if (
        !session || session.identityId !== identityId || session.revokedAt ||
        session.idleExpiresAt <= now || session.absoluteExpiresAt <= now ||
        !identity || identity.status !== "active" ||
        identity.securityVersion !== expectedSecurityVersion
      ) {
        return { outcome: "session_dead" };
      }
      // Plan 4.5: at most four identifiers, checked before the proof is spent so
      // the refusal changes nothing.
      const live = identifiers.filter((i) => i.identityId === identityId);
      if (live.length >= 4) return { outcome: "limit" };
      // Spent before the write on both paths: a duplicate costs the caller its
      // proof exactly as a success does (review P1).
      if (!consumeProof(proof, now)) return { outcome: "proof_invalid" };
      const clash = identifiers.find(
        (i) => i.type === type && i.valueNormalised === valueNormalised,
      );
      // The audit row is where the duplicate is recorded, not the response.
      if (clash) {
        audit.push(duplicateEvent);
        return { outcome: "duplicate" };
      }
      audit.push(event);
      // Same generator as production (uuidv7): a decoy that must be
      // indistinguishable from a real row cannot be distinguished by the
      // memory store answering a different id version.
      const id = uuidv7();
      identifiers.push({
        id,
        identityId,
        type,
        valueNormalised,
        isPrimary: false,
        // Owner-approved policy, register #420 comment 8253385924 section 3B.
        verifiedAt: null,
      });
      return { outcome: "added", identifierId: id };
    },
    // S3: the in-memory twin of the password change. Synchronous, so the
    // version check, the password write and the revocations cannot
    // interleave; the race proof lives in the drizzle suite.
    async changePasswordRevokingOthers({
      identityId, expectedSecurityVersion, hash, keepSessionId, now, event,
    }) {
      const keep = sessions.get(keepSessionId);
      if (
        !keep || keep.identityId !== identityId || keep.revokedAt ||
        keep.idleExpiresAt <= now || keep.absoluteExpiresAt <= now
      ) {
        return "session_dead";
      }
      const identity = identities.get(identityId);
      if (
        !identity || identity.securityVersion !== expectedSecurityVersion ||
        identity.status !== "active"
      ) {
        return "version_conflict";
      }
      identity.securityVersion += 1;
      passwords.set(identityId, hash);
      let revoked = 0;
      for (const session of sessions.values()) {
        if (
          session.identityId === identityId &&
          !session.revokedAt &&
          session.id !== keepSessionId
        ) {
          session.revokedAt = now;
          session.revokeReason = "password_changed";
          revoked++;
        }
      }
      audit.push({ ...event, metadata: { ...(event.metadata ?? {}), revokedSessions: revoked } });
      return { revoked };
    },
    // S3 reset: the in-memory twin of the reset. Synchronous, so the
    // version check, the password write, the revocation of every session
    // and the audit row cannot interleave; the transaction proof lives in
    // the drizzle race suite.
    async resetPasswordRevokingAll({
      identityId, expectedSecurityVersion, hash, now, event, proof,
    }) {
      const identity = identities.get(identityId);
      if (
        !identity || identity.securityVersion !== expectedSecurityVersion ||
        identity.status !== "active"
      ) {
        return "version_conflict";
      }
      // The version conflict is decided before the spend, so that refusal
      // leaves the proof usable; a proof already spent answers
      // "proof_invalid" and writes nothing.
      if (!consumeProof(proof, now)) return "proof_invalid";
      identity.securityVersion += 1;
      passwords.set(identityId, hash);
      let revoked = 0;
      for (const session of sessions.values()) {
        if (session.identityId === identityId && !session.revokedAt) {
          session.revokedAt = now;
          session.revokeReason = "password_reset";
          revoked++;
        }
      }
      audit.push({ ...event, metadata: { ...(event.metadata ?? {}), revokedSessions: revoked } });
      return { revoked };
    },
    async setIdentityStatus(identityId, status) {
      const i = identities.get(identityId);
      if (!i) return null;
      i.status = status;
      i.securityVersion += 1;
      return { ...i };
    },
    async touchLastSignIn(identityId, now) {
      const i = identities.get(identityId);
      if (i) i.lastSignInAt = now;
    },
    async touchLastActive(identityId, now) {
      const i = identities.get(identityId);
      if (i) i.lastActiveAt = now;
    },
    async updatePasswordHash(identityId, hash, expectedSecurityVersion) {
      const i = identities.get(identityId);
      if (!i || i.securityVersion !== expectedSecurityVersion) return false;
      passwords.set(identityId, hash);
      return true;
    },
    async writeAudit(event) { audit.push(event); },
  };

  return {
    store,
    audit,
    refreshTokens,
    passwordHashOf: (identityId: string) => passwords.get(identityId) ?? null,
    /** Reservation counts per scope, so a test can see the counters. */
    throttleCounts: (scope: "identifier" | "ip") =>
      [...throttle.entries()]
        .filter(([k]) => k.startsWith(`${scope}:`))
        .map(([, count]) => count),
    /** Models a password reset landing mid-request: new hash, new version. */
    bumpSecurityVersion(identityId: string, newPasswordHash: string) {
      const i = identities.get(identityId);
      if (!i) return;
      i.securityVersion += 1;
      passwords.set(identityId, newPasswordHash);
    },
    seedIdentity(input: {
      identity?: Partial<Identity>;
      identifier: Omit<IdentifierRecord, "id" | "identityId">;
      /** Further identifiers for the same identity (S3 removal tests). */
      extraIdentifiers?: Array<Omit<IdentifierRecord, "id" | "identityId">>;
      passwordHash: string | null;
    }) {
      const identity: Identity = {
        id: randomUUID(), status: "active", securityVersion: 1,
        lastSignInAt: null, lastActiveAt: null, deletedAt: null, ...input.identity,
      };
      identities.set(identity.id, identity);
      identifiers.push({ id: uuidv7(), identityId: identity.id, ...input.identifier });
      for (const extra of input.extraIdentifiers ?? []) {
        identifiers.push({ id: uuidv7(), identityId: identity.id, ...extra });
      }
      if (input.passwordHash) passwords.set(identity.id, input.passwordHash);
      return identity;
    },
  };
}
