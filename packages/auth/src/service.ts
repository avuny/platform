import {
  hashPassword,
  needsRehash,
  verifyDummyPassword,
  verifyPassword as defaultVerify,
} from "./crypto/password.js";
import {
  generateRefreshToken,
  hashRefreshToken,
  hmacHex,
  signAccessToken,
  verifyAccessTokenWithKeys,
} from "./crypto/tokens.js";
import { AuthErrorCode, fail, ok, type AuthResult } from "./errors.js";
import type { AuthDeps } from "./ports.js";
import {
  authPolicy,
  classifyIdentifier,
  normalizeIdentifier,
  throttleIpKey,
  validatePassword,
} from "./rules.js";
import {
  AuthAuditEvent, type SessionList, type SessionPlatform, type SessionSummary,
} from "./types.js";

export interface SignInInput {
  identifier: string;
  password: string;
  platform: SessionPlatform;
  ip: string | null;
  userAgent: string | null;
  requestId?: string | null;
}
/**
 * The caller requireAuth proved: identity, session, and the security
 * version the request was authorised against. Protected services take
 * this, never an access token (#424): the token is verified once, in
 * route middleware, and the identity travels in the request context.
 */
export interface AuthenticatedCaller {
  identityId: string;
  sessionId: string;
  securityVersion: number;
}

export interface SessionTokens {
  identityId: string;
  sessionId: string;
  accessToken: string;
  accessTokenExpiresAt: string; // ISO, books TokensSchema shape
  refreshToken: string;
}

/** The session column is a uuid; a malformed id must never reach it. */
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const windowStart = (now: Date) => {
  const w = authPolicy.throttle.windowSeconds * 1000;
  return new Date(Math.floor(now.getTime() / w) * w);
};

export function createAuthService(deps: AuthDeps) {
  const now = deps.now ?? (() => new Date());
  const verify = deps.verifyPassword ?? defaultVerify;
  const { store, keys } = deps;
  const idHmac = (value: string) => hmacHex(keys.identifierHmacKey, value);

  async function issueTokens(
    identityId: string,
    sessionId: string,
    refreshToken: string,
  ): Promise<SessionTokens> {
    const { accessToken, accessTokenExpiresAt } = signAccessToken(
      keys.accessTokenKey,
      keys.accessTokenKid,
      { sub: identityId, sid: sessionId },
      authPolicy.accessTokenTtlSeconds,
    );
    return { identityId, sessionId, accessToken, accessTokenExpiresAt, refreshToken };
  }

  async function signIn(input: SignInInput): Promise<AuthResult<SessionTokens>> {
    const at = now();
    const classified = classifyIdentifier(input.identifier);
    // Reserve before checking the password (plan 4.2); at cap, reject
    // without hashing. Unknown identifiers throttle identically.
    // Books computeIdentifierHmac(normalized submitted identifier):
    // no type prefix, unknown identifiers hash the same way.
    const identifierKey = idHmac(normalizeIdentifier(input.identifier));
    const ipKey = idHmac(`ip:${throttleIpKey(input.ip ?? "unknown")}`);
    const ws = windowStart(at);
    // Plan 4.2 reserves both counters on every attempt, so neither
    // dimension is skipped: a capped identifier does not stop the
    // attempt from counting on the IP, and a capped IP does not leave
    // the identifier uncounted. The reservations stay when the request
    // is rejected, because it was still an attempt.
    const idOk = await store.reserveThrottle(
      "identifier", identifierKey, ws, authPolicy.throttle.identifierCap,
    );
    const ipOk = await store.reserveThrottle("ip", ipKey, ws, authPolicy.throttle.ipCap);
    if (!idOk || !ipOk) {
      // The attempt was rejected before a verify, so the identifier
      // reservation is given back: a capped address must not be able to
      // lock an identifier out without a single password check. The IP
      // reservation stays, so every attempt still counts there and a
      // spray across identifiers cannot dodge that counter.
      if (idOk) await store.releaseThrottle("identifier", identifierKey, ws);
      // No audit row on throttled attempts, like books: the failure
      // audit is what books counts, so writing one would extend the
      // lockout it reports.
      return fail(AuthErrorCode.TOO_MANY_ATTEMPTS);
    }

    const found = classified
      ? await store.findIdentifier(classified.type, classified.valueNormalised)
      : null;
    const storedHash = found ? await store.getPasswordHash(found.identity.id) : null;
    // Dummy-hash verify for unknown / password-less identities so the
    // timing and the answer match a wrong password (plan 4.2).
    const isMatch = storedHash
      ? await verify(input.password, storedHash)
      : await verifyDummyPassword(input.password);
    if (!found || !storedHash || !isMatch) {
      await store.writeAudit({
        eventType: AuthAuditEvent.SIGN_IN, outcome: "failure",
        subjectIdentityId: found?.identity.id ?? null,
        identifierHmac: identifierKey, ipAddress: input.ip,
        userAgent: input.userAgent, requestId: input.requestId ?? null,
        metadata: { reason: found ? "wrong_password" : "not_found" },
      });
      return fail(AuthErrorCode.INVALID_CREDENTIALS);
    }
    // Owner-approved policy, not a default: an identifier that was added but
    // never verified is not a sign-in method. Khaled's ruling is the owner
    // decisions register, #420 comment 8253385924 section 3A, and the divergence
    // it authorises is recorded as D-AUTH-10 in docs/decisions/auth-divergence-log.md.
    // The answer is the same one a wrong password gets, so it cannot be used to
    // test which addresses an identity holds - and it comes after the password
    // check, so an unverified row does not answer faster than a wrong password.
    //
    // Type-aware, because a blanket null check would lock out a supported sign-in
    // method: books' data model permits a null verified_at for usernames only
    // (they cannot receive an OTP), and requires it for email and phone. A
    // username with a null timestamp is legitimate and signs in (review B1 at
    // 018873e9); an email or phone with one does not.
    const mustBeVerified =
      found.identifier.type === "email" || found.identifier.type === "phone";
    if (mustBeVerified && found.identifier.verifiedAt === null) {
      await store.writeAudit({
        eventType: AuthAuditEvent.SIGN_IN, outcome: "failure",
        subjectIdentityId: found.identity.id, identifierHmac: identifierKey,
        ipAddress: input.ip, userAgent: input.userAgent,
        requestId: input.requestId ?? null, metadata: { reason: "unverified_identifier" },
      });
      return fail(AuthErrorCode.INVALID_CREDENTIALS);
    }
    // Suspension is revealed only after a correct password (books D9).
    if (found.identity.status !== "active") {
      await store.writeAudit({
        eventType: AuthAuditEvent.SIGN_IN, outcome: "failure",
        subjectIdentityId: found.identity.id, identifierHmac: identifierKey,
        ipAddress: input.ip, userAgent: input.userAgent,
        requestId: input.requestId ?? null, metadata: { reason: found.identity.status },
      });
      return fail(AuthErrorCode.ACCOUNT_SUSPENDED);
    }

    const refreshToken = generateRefreshToken();
    const created = await store.createSession({
      identityId: found.identity.id,
      expectedSecurityVersion: found.identity.securityVersion,
      platform: input.platform,
      idleExpiresAt: new Date(at.getTime() + authPolicy.sessionIdleTtlSeconds * 1000),
      absoluteExpiresAt: new Date(at.getTime() + authPolicy.sessionAbsoluteTtlSeconds * 1000),
      ip: input.ip, userAgent: input.userAgent,
      refreshTokenHash: hashRefreshToken(refreshToken),
    });
    if (!created) {
      // Identity changed under us (reset/suspension/deletion race).
      return fail(AuthErrorCode.INVALID_CREDENTIALS);
    }

    // Migrate a legacy bcrypt / low-iteration hash to PBKDF2 100k
    // (books #1641 step 4b). This runs only after the session was
    // created, i.e. after security_version was re-checked under lock
    // (plan 4.3), and the write is conditional on that same version, so
    // a reset that lands mid-request is never overwritten by a rehash of
    // the old password. Best effort: never blocks sign-in.
    if (needsRehash(storedHash)) {
      try {
        await store.updatePasswordHash(
          found.identity.id,
          await hashPassword(input.password),
          found.identity.securityVersion,
        );
      } catch {
        // keep the old hash; try again on the next sign-in
      }
    }
    // Success releases both reservations, then clears identifier only.
    await store.releaseThrottle("identifier", identifierKey, ws);
    await store.releaseThrottle("ip", ipKey, ws);
    await store.clearThrottle("identifier", identifierKey);
    await store.touchLastSignIn(found.identity.id, at).catch(() => undefined);
    // khni N3C (#441): sign-in/session creation is activity too, so
    // last_active_at moves here as well as on refresh; ordinary
    // authenticated requests never write it. Best-effort like
    // last_sign_in_at: a failed touch never blocks sign-in.
    await store.touchLastActive(found.identity.id, at).catch(() => undefined);
    await store.writeAudit({
      eventType: AuthAuditEvent.SIGN_IN, outcome: "success",
      subjectIdentityId: found.identity.id, sessionId: created.session.id,
      identifierHmac: identifierKey, ipAddress: input.ip,
      userAgent: input.userAgent, requestId: input.requestId ?? null,
      metadata: { platform: input.platform },
    });
    return ok(await issueTokens(found.identity.id, created.session.id, refreshToken));
  }

  async function refresh(input: {
    refreshToken: string;
    ip: string | null;
    userAgent: string | null;
    requestId?: string | null;
  }): Promise<AuthResult<SessionTokens>> {
    const at = now();
    const presented = await store.findRefreshToken(hashRefreshToken(input.refreshToken));
    // Books refresh codes: unknown/revoked/expired are all
    // REFRESH_TOKEN_INVALID; only reuse is distinguished.
    if (!presented) return fail(AuthErrorCode.REFRESH_TOKEN_INVALID);
    const session = await store.getSession(presented.sessionId);
    if (!session || session.revokedAt) {
      return fail(AuthErrorCode.REFRESH_TOKEN_INVALID);
    }
    if (at > session.idleExpiresAt || at > session.absoluteExpiresAt) {
      return fail(AuthErrorCode.REFRESH_TOKEN_INVALID);
    }
    const identity = await store.getIdentity(session.identityId);
    // D-AUTH-08: refresh refuses suspended (and deleted) identities.
    if (!identity || identity.status !== "active") {
      await store.revokeSession(session.id, "identity_not_active", at);
      return fail(AuthErrorCode.ACCOUNT_SUSPENDED);
    }

    const reuse = async (): Promise<AuthResult<SessionTokens>> => {
      // Own-commit revocation + audit (plan 4.1): a caller rollback
      // must never resurrect the session.
      await store.revokeSession(session.id, "refresh_reuse", at);
      await store.writeAudit({
        eventType: AuthAuditEvent.REFRESH_REUSE_DETECTED, outcome: "failure",
        subjectIdentityId: session.identityId, sessionId: session.id,
        ipAddress: input.ip, userAgent: input.userAgent,
        requestId: input.requestId ?? null, metadata: {},
      });
      return fail(AuthErrorCode.REFRESH_TOKEN_REUSED);
    };

    if (presented.retiredAt) return reuse();
    if (presented.usedAt) {
      // Lost-response grace (Q3): replacement unused and inside cap.
      const replacement = await findReplacement(presented.id);
      const withinCap =
        at.getTime() - presented.usedAt.getTime() <=
        authPolicy.refreshGraceCapSeconds * 1000;
      if (!replacement || replacement.usedAt || replacement.retiredAt || !withinCap) {
        return reuse();
      }
      await store.touchLastActive(session.identityId, at).catch(() => undefined);
      // Only the call that retires the replacement may issue another,
      // so two grace retries cannot both mint a live token.
      if (!(await store.retireRefreshToken(replacement.id, at))) return reuse();
      const next = generateRefreshToken();
      const rotated = await store.rotateRefreshToken({
        presentedId: presented.id, newTokenHash: hashRefreshToken(next), now: at,
        expect: "used", idleExpiresAt: nextIdleExpiry(session, at),
      });
      // A concurrent rotation of this token won: reuse, and the session
      // goes with it (plan 4.3 rotation table).
      if (!rotated) return reuse();
      return ok(await issueTokens(session.identityId, session.id, next));
    }
    const next = generateRefreshToken();
    const rotated = await store.rotateRefreshToken({
      presentedId: presented.id, newTokenHash: hashRefreshToken(next), now: at,
      expect: "current", idleExpiresAt: nextIdleExpiry(session, at),
    });
    if (!rotated) return reuse();
    await store.touchLastActive(session.identityId, at).catch(() => undefined);
    return ok(await issueTokens(session.identityId, session.id, next));
  }

  // 6A: the idle window slides on refresh and never outlives the
  // absolute one. Clamped here, once, so both adapters write the same
  // value and the schema's idle <= absolute check can only ever catch a
  // bug rather than a missing clamp.
  function nextIdleExpiry(session: { absoluteExpiresAt: Date }, at: Date): Date {
    const sliding = at.getTime() + authPolicy.sessionIdleTtlSeconds * 1000;
    return new Date(Math.min(sliding, session.absoluteExpiresAt.getTime()));
  }

  async function findReplacement(parentId: string) {
    // Q3 grace needs the replacement of a used token. This is part of
    // AuthStore, not an optional capability: an adapter that leaves it
    // out cannot silently break grace into fail-closed reuse revocation.
    return store.findRefreshTokenByParent(parentId);
  }

  async function signOut(input: {
    sessionId: string;
    ip: string | null;
    userAgent: string | null;
    requestId?: string | null;
  }): Promise<AuthResult<true>> {
    const at = now();
    const session = await store.getSession(input.sessionId);
    if (session && !session.revokedAt) {
      await store.revokeSession(session.id, "sign_out", at);
      await store.writeAudit({
        eventType: AuthAuditEvent.SIGN_OUT, outcome: "success",
        subjectIdentityId: session.identityId, sessionId: session.id,
        ipAddress: input.ip, userAgent: input.userAgent,
        requestId: input.requestId ?? null, metadata: {},
      });
    }
    return ok(true);
  }

  /**
   * 6A: sign-out with the refresh token as the credential.
   *
   * The bearer path needs an unexpired access token, so fifteen minutes
   * after sign-in a client cannot sign out at all: the cookie is deleted
   * in the browser while the session and its refresh token stay live for
   * the whole idle TTL. This path finds the session from the refresh
   * token instead. It is idempotent and reveals nothing: an unknown or
   * already-revoked token is a success, because the caller's intent is
   * "end this session" and there is no session left to end.
   */
  async function signOutWithRefreshToken(input: {
    refreshToken: string;
    ip: string | null;
    userAgent: string | null;
    requestId?: string | null;
  }): Promise<AuthResult<true>> {
    const at = now();
    const presented = await store.findRefreshToken(hashRefreshToken(input.refreshToken));
    // Only a *current* token is a credential. A used or retired token is
    // the artefact reuse detection exists for: if it could end the
    // session, anyone who ever held one (a shared laptop, a logged proxy,
    // a rotated-out cookie) could revoke the live session at any later
    // time, and the audit row would call it a sign-out instead of reuse.
    // An expired session is not signed out either - there is nothing left
    // to end, and writing a sign_out success for it would be a lie.
    // Every one of these is the same idempotent 200 as an unknown cookie,
    // so the answer reveals nothing.
    if (!presented || presented.usedAt || presented.retiredAt) return ok(true);
    const session = await store.getSession(presented.sessionId);
    if (!session || session.revokedAt) return ok(true);
    if (at > session.idleExpiresAt || at > session.absoluteExpiresAt) return ok(true);
    await store.revokeSession(session.id, "sign_out", at);
    await store.writeAudit({
      eventType: AuthAuditEvent.SIGN_OUT, outcome: "success",
      subjectIdentityId: session.identityId, sessionId: session.id,
      ipAddress: input.ip, userAgent: input.userAgent,
      requestId: input.requestId ?? null,
      metadata: { credential: "refresh_token" },
    });
    return ok(true);
  }

  /** Session row checked on every request: revocation is immediate. */
  async function requireAuth(
    accessToken: string,
  ): Promise<AuthResult<AuthenticatedCaller>> {
    // Books requireAuth: every failure is UNAUTHENTICATED 401 —
    // invalid token, inactive/revoked session, non-active user are
    // indistinguishable to the caller.
    const claims = verifyAccessTokenWithKeys(keys, accessToken);
    if (!claims) return fail(AuthErrorCode.UNAUTHENTICATED);
    const session = await store.getSession(claims.sid);
    if (!session || session.identityId !== claims.sub || session.revokedAt) {
      return fail(AuthErrorCode.UNAUTHENTICATED);
    }
    const at = now();
    if (at > session.idleExpiresAt || at > session.absoluteExpiresAt) {
      return fail(AuthErrorCode.UNAUTHENTICATED);
    }
    const identity = await store.getIdentity(session.identityId);
    if (!identity || identity.status !== "active") {
      return fail(AuthErrorCode.UNAUTHENTICATED);
    }
    // The version this request was authorised against travels with the answer:
    // a caller that re-reads the identity later would adopt a version bumped in
    // the gap (a password change keeps the current session alive by design), and
    // its transaction check would then pass against the new version instead of
    // rejecting the change that landed after authorisation.
    return ok({
      identityId: session.identityId,
      sessionId: session.id,
      securityVersion: identity.securityVersion,
    });
  }

  /** D-AUTH-08: suspension revokes all sessions in the same step. */
  async function suspendIdentity(identityId: string): Promise<AuthResult<true>> {
    const at = now();
    const updated = await store.setIdentityStatus(identityId, "suspended", at);
    if (!updated) return fail(AuthErrorCode.UNAUTHENTICATED);
    await store.revokeAllSessions(identityId, "suspended", at);
    return ok(true);
  }

  /**
   * S3 account management: one page of the caller's own sessions, live
   * ones first, with the calling session marked so a client can label
   * "this device". The calling session is always on the page and
   * `truncated` says whether more rows exist, so a run of newer dead
   * sessions cannot hide a live one. Nothing about another identity is
   * reachable: the list is keyed on the identity the access token
   * resolved to, never on a parameter.
   */
  async function listSessions(
    caller: AuthenticatedCaller,
    limit = 20,
  ): Promise<AuthResult<SessionList>> {
    const page = await store.listSessions({
      identityId: caller.identityId,
      currentSessionId: caller.sessionId,
      now: now(),
      limit,
    });
    return ok({
      sessions: page.sessions.map((session): SessionSummary => ({
        id: session.id,
        platform: session.platform,
        createdAt: session.createdAt,
        idleExpiresAt: session.idleExpiresAt,
        absoluteExpiresAt: session.absoluteExpiresAt,
        revokedAt: session.revokedAt,
        current: session.id === caller.sessionId,
      })),
      truncated: page.truncated,
    });
  }

  /**
   * S3: revoke one of the caller's own sessions. A session id belonging
   * to somebody else answers exactly as an unknown one does - the same
   * UNAUTHENTICATED a missing token gets - so the endpoint cannot be
   * used to probe which session ids exist. A malformed id is rejected
   * before the store is touched: the column is a uuid, and letting a
   * non-uuid reach Postgres would answer 500 instead of the same 401,
   * which is the probe the rest of this handler exists to prevent.
   *
   * The revocation and its audit row are one store transaction, so a
   * failed audit cannot leave a revocation with no evidence, and the
   * audit is written only for the call that actually changed the row.
   */
  async function revokeSession(input: {
    caller: AuthenticatedCaller;
    sessionId: string;
    ip: string | null;
    userAgent: string | null;
    requestId?: string | null;
  }): Promise<AuthResult<true>> {
    if (!UUID_PATTERN.test(input.sessionId)) return fail(AuthErrorCode.UNAUTHENTICATED);
    const outcome = await store.revokeSessionAudited({
      identityId: input.caller.identityId,
      sessionId: input.sessionId,
      reason: "revoked_by_user",
      now: now(),
      event: {
        eventType: AuthAuditEvent.SIGN_OUT, outcome: "success",
        subjectIdentityId: input.caller.identityId, sessionId: input.sessionId,
        ipAddress: input.ip, userAgent: input.userAgent,
        requestId: input.requestId ?? null, metadata: { scope: "one" },
      },
    });
    // An unknown or foreign id is the same refusal as a bad token; an
    // already-revoked session of the caller's is the idempotent success a
    // repeated sign-out gets, with no second audit row.
    if (outcome === "missing") return fail(AuthErrorCode.UNAUTHENTICATED);
    return ok(true);
  }

  /**
   * S3: sign out everywhere. Every live session of the calling identity
   * is revoked, the calling one included, and the count is returned so
   * the client can say how many were ended. The audit rows are written in
   * the same transaction as the revocations, one per revoked session, so
   * the audited set is exactly the revoked set however many sessions the
   * identity has.
   */
  async function signOutAllSessions(input: {
    caller: AuthenticatedCaller;
    ip: string | null;
    userAgent: string | null;
    requestId?: string | null;
  }): Promise<AuthResult<{ revoked: number }>> {
    const revoked = await store.revokeAllSessionsAudited({
      identityId: input.caller.identityId,
      reason: "sign_out_all",
      now: now(),
      event: {
        eventType: AuthAuditEvent.SIGN_OUT, outcome: "success",
        subjectIdentityId: input.caller.identityId,
        ipAddress: input.ip, userAgent: input.userAgent,
        requestId: input.requestId ?? null, metadata: { scope: "all" },
      },
    });
    return ok({ revoked });
  }

  /**
   * S3 criterion 1: change the password as a user action, revoking every
   * other session in the same transaction. The current password is
   * verified inline, which is books' shape (no reauth record, no time
   * window) and the Q2 option A reading: if that ruling goes the other
   * way, a challenge step is added here rather than the handler being
   * rebuilt.
   *
   * The new password is validated before the current one is verified, so
   * a weak password is 422 whatever the current password is (D-AUTH-05),
   * and the version the caller was authorised against is passed down so a
   * change that raced a reset loses instead of overwriting it.
   */
  async function changePassword(input: {
    caller: AuthenticatedCaller;
    currentPassword: string;
    newPassword: string;
    ip: string | null;
    userAgent: string | null;
    requestId?: string | null;
  }): Promise<AuthResult<{ revoked: number }>> {
    const at = now();
    // The weak-password refusal comes first and costs nothing (D-AUTH-05):
    // a weak new password is 422 whatever else is wrong, and it is not a
    // guess at the current password, so it must not consume a throttle
    // reservation. Reserved first, it did - five typos in the new password
    // would lock the caller out of the endpoint, and the capped answer would
    // be 429 for a request that never verified the current password at all.
    // It is audited here rather than left silent.
    const weak = validatePassword(input.newPassword);
    if (!weak.ok) {
      await store.writeAudit({
        eventType: AuthAuditEvent.PASSWORD_CHANGED, outcome: "failure",
        subjectIdentityId: input.caller.identityId, sessionId: input.caller.sessionId,
        ipAddress: input.ip, userAgent: input.userAgent,
        requestId: input.requestId ?? null, metadata: { reason: "weak_password" },
      });
      return weak;
    }
    // The current password is a credential check, so it is throttled and
    // every refusal is audited - the same reservation the sign-in path
    // uses, keyed on the identity rather than on an identifier, because the
    // caller is already authenticated and the thing being guessed is the
    // account password. Without this a session holder had an unlimited,
    // unlogged oracle at one scrypt each.
    const ws = windowStart(at);
    const identityKey = hmacHex(keys.identifierHmacKey, `change-password:${input.caller.identityId}`);
    const allowed = await store.reserveThrottle(
      "identifier", identityKey, ws, authPolicy.throttle.identifierCap,
    );
    if (!allowed) {
      // The capped refusal is audited as well. Sign-in does not audit its
      // capped attempts - there the cap is the unauthenticated boundary -
      // but this caller holds a live session, so a refusal that left no row
      // would be the same silence the throttle was added to end. One row is
      // written per refused request and this route installs no limiter, so a
      // session holder can write these rows at request rate: named here
      // rather than claimed away. The weak-password refusal above has the
      // same exposure for the same reason - it must not spend a guess, so it
      // cannot sit behind the throttle.
      await store.writeAudit({
        eventType: AuthAuditEvent.PASSWORD_CHANGED, outcome: "failure",
        subjectIdentityId: input.caller.identityId, sessionId: input.caller.sessionId,
        ipAddress: input.ip, userAgent: input.userAgent,
        requestId: input.requestId ?? null, metadata: { reason: "throttled" },
      });
      return fail(AuthErrorCode.TOO_MANY_ATTEMPTS);
    }
    // The version is captured BEFORE the password check, which is the whole
    // point of it: plan 4.3 requires the write to be conditional on what was
    // read before the check. Reading it afterwards would let a reset that
    // lands mid-request be adopted as this request's own version, and then
    // overwritten by it.
    const identity = await store.getIdentity(input.caller.identityId);
    if (!identity) return fail(AuthErrorCode.UNAUTHENTICATED);
    const stored = await store.getPasswordHash(input.caller.identityId);
    const isMatch = stored
      ? await verify(input.currentPassword, stored)
      : await verifyDummyPassword(input.currentPassword);
    if (!stored || !isMatch) {
      await store.writeAudit({
        eventType: AuthAuditEvent.PASSWORD_CHANGED, outcome: "failure",
        subjectIdentityId: input.caller.identityId, sessionId: input.caller.sessionId,
        ipAddress: input.ip, userAgent: input.userAgent,
        requestId: input.requestId ?? null,
        metadata: { reason: stored ? "wrong_current_password" : "no_password" },
      });
      return fail(AuthErrorCode.INVALID_CURRENT_PASSWORD);
    }
    const outcome = await store.changePasswordRevokingOthers({
      identityId: input.caller.identityId,
      expectedSecurityVersion: identity.securityVersion,
      hash: await hashPassword(input.newPassword),
      keepSessionId: input.caller.sessionId,
      now: at,
      event: {
        eventType: AuthAuditEvent.PASSWORD_CHANGED, outcome: "success",
        subjectIdentityId: input.caller.identityId,
        ipAddress: input.ip, userAgent: input.userAgent,
        requestId: input.requestId ?? null,
      },
    });
    // A lost race is audited and answered honestly. 403
    // INVALID_CURRENT_PASSWORD would tell a caller who typed the right
    // password that it was wrong and leave an operator unable to see that
    // the change lost; 401 says what happened - the credential this request
    // was authorised against is no longer current, so sign in again.
    if (outcome === "session_dead" || outcome === "version_conflict") {
      await store.writeAudit({
        eventType: AuthAuditEvent.PASSWORD_CHANGED, outcome: "failure",
        subjectIdentityId: input.caller.identityId, sessionId: input.caller.sessionId,
        ipAddress: input.ip, userAgent: input.userAgent,
        requestId: input.requestId ?? null,
        metadata: {
          reason: outcome === "session_dead" ? "session_dead" : "version_conflict",
        },
      });
      // The current password was right; the request lost a race through no
      // fault of the caller's input. Keeping the reservation would charge a
      // correct password against a cap that exists for wrong ones, so a
      // client retrying after a lost race would walk itself into 429 while
      // typing the right password every time.
      await store.releaseThrottle("identifier", identityKey, ws);
      return fail(AuthErrorCode.UNAUTHENTICATED);
    }
    // The attempt succeeded, so its reservation is given back: a correct
    // password must not count against a cap that exists for wrong ones.
    await store.releaseThrottle("identifier", identityKey, ws);
    return ok(outcome);
  }

  return {
    signIn, refresh, signOut, signOutWithRefreshToken, requireAuth, suspendIdentity,
    listSessions, revokeSession, signOutAllSessions, changePassword,
  };
}
export type AuthService = ReturnType<typeof createAuthService>;
