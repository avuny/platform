import type { OtpPurpose } from "./crypto/otp.js";
import type {
  AuditEventInput,
  Identity,
  IdentifierRecord,
  RefreshTokenRecord,
  SessionRecord,
} from "./types.js";

/**
 * Plan 4.4: "Proofs are single-use, bound to purpose and identifier". A store
 * method that redeems a proof takes the binding and spends it in the SAME
 * transaction as its writes, conditionally: one statement matches the row on
 * id, purpose and identifier binding, requires it verified and unspent, and
 * sets `consumed_at`. Zero rows matched means the proof was already spent, so
 * the caller answers exactly as it would for a forged one.
 *
 * The consume must come after every refusal that must leave the proof usable
 * (a weak password, LAST_IDENTIFIER, a version conflict) and inside the
 * transaction, so a refusal that returns before the consume writes nothing.
 */
export interface ProofConsume {
  /** `proof.jti`: the challenge the proof was issued for. */
  challengeId: string;
  purpose: OtpPurpose;
  /** Purpose-prefixed HMAC of the identifier the proof was minted for. */
  identifierHmac: string;
}

// Internal ports (plan 5.2). ./drizzle is the only production
// implementation; ./testing provides the in-memory one.
//
// Atomicity contract every adapter owes the service (plan 4.1-4.3):
// - reserveThrottle is one conditional upsert per counter row.
// - rotateRefreshToken is conditional on the presented row still being
//   current (unused, not retired) and returns null when it lost that
//   race; the service reads null as reuse.
// - createSession locks the identity row and re-checks status and
//   security_version against the values read before the password check.
// - updatePasswordHash is conditional on security_version so a rehash
//   can never overwrite a password a reset just wrote.
// The in-memory store satisfies these in one synchronous step; the
// drizzle adapter must satisfy them with single statements or
// transactions, and that obligation is unproven until its race suite
// runs (schema gate).
export interface AuthStore {
  findIdentifier(
    type: IdentifierRecord["type"],
    valueNormalised: string,
  ): Promise<{ identifier: IdentifierRecord; identity: Identity } | null>;
  getPasswordHash(identityId: string): Promise<string | null>;
  getIdentity(identityId: string): Promise<Identity | null>;
  reserveThrottle(
    scope: "identifier" | "ip",
    keyHmac: string,
    windowStart: Date,
    cap: number,
  ): Promise<boolean>;
  releaseThrottle(
    scope: "identifier" | "ip",
    keyHmac: string,
    windowStart: Date,
  ): Promise<void>;
  clearThrottle(scope: "identifier", keyHmac: string): Promise<void>;
  createSession(input: {
    identityId: string;
    expectedSecurityVersion: number;
    platform: SessionRecord["platform"];
    idleExpiresAt: Date;
    absoluteExpiresAt: Date;
    ip: string | null;
    userAgent: string | null;
    refreshTokenHash: string;
  }): Promise<{ session: SessionRecord; refreshToken: RefreshTokenRecord } | null>;
  getSession(sessionId: string): Promise<SessionRecord | null>;
  /**
   * S3 account management: one page of the sessions an identity has.
   * Revoked and expired rows are included - a client shows "signed out"
   * entries - but live ones come first and `currentSessionId` is always
   * on the page, so a run of newer dead rows cannot push a live session
   * (the caller's own included) off the list. Within a group the order is
   * `created_at desc, id desc`: a total order, so two reads of unchanged
   * rows return the same page. `limit` is enforced by the store, and
   * `truncated` reports that more rows exist than the page shows.
   */
  listSessions(input: {
    identityId: string;
    currentSessionId: string;
    now: Date;
    limit: number;
  }): Promise<{ sessions: SessionRecord[]; truncated: boolean }>;
  findRefreshToken(tokenHash: string): Promise<RefreshTokenRecord | null>;
  getRefreshToken(id: string): Promise<RefreshTokenRecord | null>;
  /** The replacement issued for a token: Q3 lost-response grace needs it. */
  findRefreshTokenByParent(parentId: string): Promise<RefreshTokenRecord | null>;
  /**
   * Conditional rotation: marks the presented row used and inserts its
   * replacement, or returns null when the presented row was not in the
   * state the caller expected (another request got there first, which
   * the service reads as reuse). Drizzle, under the session-row lock and
   * in one transaction:
   * - `expect: "current"` (normal rotation): `UPDATE refresh_tokens SET
   *   used_at = $now WHERE id = $id AND used_at IS NULL AND retired_at
   *   IS NULL RETURNING *`.
   * - `expect: "used"` (Q3 grace, after its replacement was retired):
   *   `UPDATE refresh_tokens SET used_at = $now WHERE id = $id AND
   *   used_at IS NOT NULL AND retired_at IS NULL RETURNING *`.
   */
  rotateRefreshToken(input: {
    presentedId: string;
    newTokenHash: string;
    now: Date;
    expect: "current" | "used";
    /**
     * The session's new idle expiry (6A sliding expiry). The service
     * computes it, already clamped to the session's absolute expiry, and
     * the adapter writes it in the same transaction as the rotation: a
     * rotation that leaves idle_expires_at where it was turns a sliding
     * window into a fixed one, and a user who refreshes every five
     * minutes is still logged out 30 days after sign-in.
     */
    idleExpiresAt: Date;
  }): Promise<RefreshTokenRecord | null>;
  /**
   * Conditional retire: true only for the call that retired it, so a
   * second grace retry cannot issue a second live token from one
   * replacement. Drizzle: `UPDATE refresh_tokens SET retired_at = $now
   * WHERE id = $id AND retired_at IS NULL`.
   */
  retireRefreshToken(id: string, now: Date): Promise<boolean>;
  revokeSession(sessionId: string, reason: string, now: Date): Promise<void>;
  revokeAllSessions(identityId: string, reason: string, now: Date): Promise<number>;
  /**
   * S3: revoke one session of the identity and write its success-audit
   * row in the same transaction, so a failed audit cannot leave a
   * revocation with no evidence and a retry cannot audit the same
   * revocation twice (plan 4.1, D-AUTH-02). `revoked` only for the call
   * that changed the row, `already` when the caller's own session was
   * already revoked, `missing` when the id is not a session of this
   * identity - so the service can answer an unknown or foreign id with
   * the same refusal without ever writing an audit row for it.
   */
  revokeSessionAudited(input: {
    identityId: string;
    sessionId: string;
    reason: string;
    now: Date;
    event: AuditEventInput;
  }): Promise<"revoked" | "already" | "missing">;
  /**
   * S3: revoke every live session of the identity and write one success
   * audit row per revoked session in the same transaction. Returns the
   * number of rows revoked, which is exactly the set audited - the audit
   * is not written from a separate, capped snapshot.
   */
  revokeAllSessionsAudited(input: {
    identityId: string;
    reason: string;
    now: Date;
    event: Omit<AuditEventInput, "sessionId">;
  }): Promise<number>;
  /**
   * S3: remove one identifier of the identity, refusing when it is the
   * last verified one the identity has. The count and the delete are
   * decided under a per-identity transaction lock, so two concurrent
   * removals of two identifiers cannot both succeed and leave the
   * identity with none - which a bare conditional delete allows, because
   * both transactions read the count before either delete lands.
   *
   * "missing" covers both an unknown id and an id belonging to somebody
   * else: the caller must not be able to tell the two apart.
   */
  removeIdentifierGuarded(input: {
    identityId: string;
    identifierId: string;
    event: Omit<AuditEventInput, "sessionId">;
    /**
     * The re-auth proof authorising this removal, spent in the same
     * transaction as the delete. "missing" and "last" are decided before
     * the consume, so a refusal that changes nothing leaves the proof
     * usable; "proof_invalid" means the proof had already been spent.
     */
    proof: ProofConsume;
    /** The instant the spend is stamped with; the service passes its clock. */
    now: Date;
  }): Promise<"removed" | "missing" | "last" | "proof_invalid">;
  /**
   * S3: add a sign-in method to the identity, stored unverified, behind a
   * re-auth proof spent in the same transaction as the insert. A value that
   * any identity already holds answers "duplicate" rather than surfacing the
   * partial unique index as a 500, and a refusal that changes nothing leaves
   * the proof usable - the same ordering the guarded removal uses.
   *
   * The insert is the duplicate check: the partial unique index on
   * (type, value_normalised) decides it under the per-identity advisory
   * lock, so two concurrent adds of one value cannot both win.
   *
   * The new row is unverified (owner-approved policy, the register at #420
   * comment 8253385924 section 3B): it can neither sign in nor reset until a
   * verify step sets verified_at, and it is never primary.
   */
  addIdentifierGuarded(input: {
    identityId: string;
    /**
     * The session the caller was authorised against, re-checked inside the
     * transaction so an add that raced a sign-out-all, a reset, a password
     * change or a suspension writes nothing (review 1 at 978f720f).
     */
    sessionId: string;
    /** The security version the caller was authorised against; a change means
     * something moved under this request. */
    expectedSecurityVersion: number;
    type: IdentifierRecord["type"];
    valueNormalised: string;
    event: Omit<AuditEventInput, "sessionId">;
    /**
     * Written instead of `event` when the value is already taken. The caller
     * answers that case exactly as it answers a success, so this audit row is
     * the only place the truth is recorded: the operator sees the duplicate,
     * the client does not.
     */
    duplicateEvent: Omit<AuditEventInput, "sessionId">;
    proof: ProofConsume;
    now: Date;
  }): Promise<
    | { outcome: "added"; identifierId: string }
    | { outcome: "duplicate" }
    | { outcome: "proof_invalid" }
    | { outcome: "limit" }
    | { outcome: "session_dead" }
  >;
  /**
   * S3 set-primary (issue #12): make one of the identity's own verified
   * identifiers the primary one, behind a re-auth proof spent in the same
   * transaction as the swap.
   *
   * The swap is two statements in one transaction - unset the current
   * primary, then set the target - because the partial unique index on
   * (identity_id) where is_primary permits at most one primary row, and
   * PostgreSQL checks it per statement rather than per transaction.
   *
   * Refusals that change nothing ("missing", "unverified", "unchanged",
   * "session_dead") are decided before the proof is spent, so a refusal
   * leaves the proof usable - the same ordering the guarded add and removal
   * use. "unchanged" is a success with no write: the caller asked for a state
   * the row is already in, and spending a proof on a no-op would be a cost
   * with no effect.
   *
   * This is the one place a primary moves. A promote rule for removing a
   * primary - the open owner decision on #12 - belongs here when it is ruled:
   * the removal path would call this same guarded promotion with its own
   * audit event rather than reimplementing the swap, so the rule can change
   * without touching the removal transaction.
   */
  setPrimaryIdentifierGuarded(input: {
    identityId: string;
    /** The session the caller was authorised against, re-checked inside the
     * transaction so a promotion that raced a sign-out-all, a reset, a
     * password change or a suspension writes nothing. */
    sessionId: string;
    /** The security version the caller was authorised against. */
    expectedSecurityVersion: number;
    identifierId: string;
    event: Omit<AuditEventInput, "sessionId">;
    proof: ProofConsume;
    now: Date;
  }): Promise<
    | { outcome: "promoted" }
    | { outcome: "unchanged" }
    | { outcome: "missing" }
    | { outcome: "unverified" }
    | { outcome: "proof_invalid" }
    | { outcome: "session_dead" }
  >;
  /**
   * S3 usernames (issue #12): change the value of the identity's existing
   * username identifier, behind a re-auth proof spent in the same
   * transaction as the write.
   *
   * Mechanics only - the policy is unruled and lives in one place. Usernames
   * are exempt from OTP verification today (a username cannot receive a code,
   * which is why the sign-in refusal is type-aware and why the add route
   * refuses them outright), so what a username change *requires* is an owner
   * decision. The conservative default implemented here: the change takes the
   * same fresh re-auth proof every sensitive action takes, and the new value
   * is stored unverified, because a value nobody verified is not a sign-in
   * method. If the ruling is that a username change needs a verification step
   * or no proof at all, it changes in this method's ordering and in the
   * service, not across the slice.
   *
   * A primary username is refused rather than demoted: the schema requires a
   * primary to be verified, and this method writes verified_at null, so
   * demoting silently would be the wrong direction to guess.
   */
  changeUsernameGuarded(input: {
    identityId: string;
    sessionId: string;
    expectedSecurityVersion: number;
    valueNormalised: string;
    event: Omit<AuditEventInput, "sessionId">;
    /** Written instead of `event` when the value is taken; the caller answers
     * that case as a success, so this row is the only place the truth is. */
    duplicateEvent: Omit<AuditEventInput, "sessionId">;
    proof: ProofConsume;
    now: Date;
  }): Promise<
    | { outcome: "changed" }
    | { outcome: "unchanged" }
    | { outcome: "missing" }
    | { outcome: "primary" }
    | { outcome: "duplicate" }
    | { outcome: "proof_invalid" }
    | { outcome: "session_dead" }
  >;
  /**
   * S3 criterion 1: set a new password and revoke every other session of
   * the identity in one transaction, conditional on the security version
   * the caller was authorised against. A version that moved (a reset or a
   * concurrent change landed first) returns "version_conflict" and
   * changes nothing, so two concurrent changes cannot both win and the
   * loser cannot revoke the winner's sessions.
   *
   * The same transaction re-checks two things the authorisation step
   * cannot: that the caller's own session is still live and unexpired
   * ("session_dead") and that the identity is still active (folded into
   * the conditional bump, so an inactive identity answers
   * "version_conflict"). Either failing writes nothing, so a request that
   * raced a suspension or a sign-out-all cannot leave a password or an
   * audit row behind for a caller who no longer exists.
   *
   * The caller's own session survives a successful change: changing a
   * password should not sign the person out of the device they are using.
   */
  changePasswordRevokingOthers(input: {
    identityId: string;
    expectedSecurityVersion: number;
    hash: string;
    keepSessionId: string;
    now: Date;
    event: Omit<AuditEventInput, "sessionId">;
  }): Promise<{ revoked: number } | "version_conflict" | "session_dead">;
  /**
   * S3 criterion 1, the reset half: set a new password and revoke every
   * session of the identity - including the one the request came from -
   * in one transaction, conditional on the security version the reset
   * proof was redeemed against.
   *
   * A reset is what an owner does when the password is gone, so unlike a
   * change it keeps nobody signed in: a session that survived a reset
   * would be exactly the session an attacker with the old password holds.
   * A version that moved (a concurrent change, a suspension) returns
   * "version_conflict" and writes nothing, so a reset cannot land on top
   * of a change that already won.
   */
  resetPasswordRevokingAll(input: {
    identityId: string;
    expectedSecurityVersion: number;
    hash: string;
    now: Date;
    event: Omit<AuditEventInput, "sessionId">;
    /**
     * The FORGET_PASSWORD proof being redeemed, spent in the same
     * transaction as the write. A version conflict is decided before the
     * consume, so the refusal leaves the proof usable; "proof_invalid"
     * means the proof had already been spent.
     */
    proof: ProofConsume;
  }): Promise<{ revoked: number } | "version_conflict" | "proof_invalid">;
  setIdentityStatus(
    identityId: string,
    status: Identity["status"],
    now: Date,
  ): Promise<Identity | null>;
  /**
   * identities.last_sign_in_at: when the identity last completed a
   * sign-in (session creation). Distinct from last_active_at below:
   * refresh moves activity, never the sign-in time (khni N3C, #441).
   */
  touchLastSignIn(identityId: string, now: Date): Promise<void>;
  /**
   * identities.last_active_at: when the identity was last active —
   * sign-in/session creation and refresh (khni N3C, #441). Ordinary
   * authenticated requests must not write it, so it is not a
   * per-request heartbeat. Books updateUserLastActive on refresh. Stored in
   * identities.last_active_at, in migration 0000 (the M1 amendment):
   * the approved draft omitted the column while this port, the refresh
   * path, the memory store and books all assumed it (#10, #6 11:12).
   */
  touchLastActive(identityId: string, now: Date): Promise<void>;
  /**
   * Books updateUserPassword: rehash-on-sign-in target (#1641).
   * Conditional on security_version, so a rehash of the old password
   * cannot land after a reset bumped it (plan 4.3). Returns false when
   * the version moved and nothing was written.
   */
  updatePasswordHash(
    identityId: string,
    hash: string,
    expectedSecurityVersion: number,
  ): Promise<boolean>;
  writeAudit(event: AuditEventInput): Promise<void>;
}

export interface AuthKeys {
  /** Versioned HMAC key for identifier/throttle/audit correlation. */
  identifierHmacKey: string;
  keyVersion: number;
  /** Access-token signing key; kid enables rotation (plan 4.6). */
  accessTokenKey: string;
  accessTokenKid: string;
  /**
   * 6A: the keys this service will verify, by kid. When set, a token is
   * verified with the key its own kid names and a token whose kid is
   * unknown is refused - that is what makes rotation possible without
   * logging every session out. When unset, the single accessTokenKey is
   * used and the kid header is not consulted, which is the pre-rotation
   * behaviour.
   */
  accessTokenKeys?: Record<string, string>;
}

export interface AuthDeps {
  store: AuthStore;
  keys: AuthKeys;
  now?: () => Date;
  /** Injectable for the dummy-hash service-level test. */
  verifyPassword?: (password: string, stored: string) => Promise<boolean>;
}
