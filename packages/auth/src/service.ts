import { getDummyHash, verifyPassword as defaultVerify } from "./crypto/password.js";
import {
  generateRefreshToken,
  hashRefreshToken,
  hmacHex,
  signAccessToken,
  verifyAccessToken,
} from "./crypto/tokens.js";
import { AuthErrorCode, fail, ok, type AuthResult } from "./errors.js";
import type { AuthDeps } from "./ports.js";
import { authPolicy, classifyIdentifier, throttleIpKey } from "./rules.js";
import { AuthAuditEvent, type SessionPlatform } from "./types.js";

export interface SignInInput {
  identifier: string;
  password: string;
  platform: SessionPlatform;
  ip: string | null;
  userAgent: string | null;
  requestId?: string | null;
}
export interface SessionTokens {
  identityId: string;
  sessionId: string;
  accessToken: string;
  accessTokenExpiresAt: Date;
  refreshToken: string;
}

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
    at: Date,
  ): Promise<SessionTokens> {
    const exp = Math.floor(at.getTime() / 1000) + authPolicy.accessTokenTtlSeconds;
    return {
      identityId,
      sessionId,
      accessToken: signAccessToken(keys.accessTokenKey, keys.accessTokenKid, {
        sub: identityId,
        sid: sessionId,
        exp,
      }),
      accessTokenExpiresAt: new Date(exp * 1000),
      refreshToken,
    };
  }

  async function signIn(input: SignInInput): Promise<AuthResult<SessionTokens>> {
    const at = now();
    const classified = classifyIdentifier(input.identifier);
    // Reserve before checking the password (plan 4.2); at cap, reject
    // without hashing. Unknown identifiers throttle identically.
    const identifierKey = idHmac(
      classified ? `${classified.type}:${classified.valueNormalised}` : "unknown",
    );
    const ipKey = idHmac(`ip:${throttleIpKey(input.ip ?? "unknown")}`);
    const ws = windowStart(at);
    const idOk = await store.reserveThrottle(
      "identifier", identifierKey, ws, authPolicy.throttle.identifierCap,
    );
    const ipOk = idOk
      ? await store.reserveThrottle("ip", ipKey, ws, authPolicy.throttle.ipCap)
      : false;
    if (!idOk || !ipOk) {
      await store.writeAudit({
        eventType: AuthAuditEvent.SIGN_IN, outcome: "failure",
        identifierHmac: identifierKey, ipAddress: input.ip,
        userAgent: input.userAgent, requestId: input.requestId ?? null,
        metadata: { reason: "throttled" },
      });
      return fail(AuthErrorCode.TOO_MANY_ATTEMPTS, "Too many failed attempts. Please try again later.");
    }

    const found = classified
      ? await store.findIdentifier(classified.type, classified.valueNormalised)
      : null;
    const storedHash = found ? await store.getPasswordHash(found.identity.id) : null;
    // Dummy-hash verify for unknown / password-less identities so the
    // timing and the answer match a wrong password (plan 4.2).
    const isMatch = await verify(input.password, storedHash ?? (await getDummyHash()));
    if (!found || !storedHash || !isMatch) {
      await store.writeAudit({
        eventType: AuthAuditEvent.SIGN_IN, outcome: "failure",
        subjectIdentityId: found?.identity.id ?? null,
        identifierHmac: identifierKey, ipAddress: input.ip,
        userAgent: input.userAgent, requestId: input.requestId ?? null,
        metadata: { reason: found ? "wrong_password" : "not_found" },
      });
      return fail(AuthErrorCode.INVALID_CREDENTIALS, "Invalid credentials");
    }
    // Suspension is revealed only after a correct password (books D9).
    if (found.identity.status !== "active") {
      await store.writeAudit({
        eventType: AuthAuditEvent.SIGN_IN, outcome: "failure",
        subjectIdentityId: found.identity.id, identifierHmac: identifierKey,
        ipAddress: input.ip, userAgent: input.userAgent,
        requestId: input.requestId ?? null, metadata: { reason: found.identity.status },
      });
      return fail(AuthErrorCode.ACCOUNT_SUSPENDED, "Account is suspended");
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
      return fail(AuthErrorCode.INVALID_CREDENTIALS, "Invalid credentials");
    }
    // Success releases both reservations, then clears identifier only.
    await store.releaseThrottle("identifier", identifierKey, ws);
    await store.releaseThrottle("ip", ipKey, ws);
    await store.clearThrottle("identifier", identifierKey);
    await store.touchLastSignIn(found.identity.id, at).catch(() => undefined);
    await store.writeAudit({
      eventType: AuthAuditEvent.SIGN_IN, outcome: "success",
      subjectIdentityId: found.identity.id, sessionId: created.session.id,
      identifierHmac: identifierKey, ipAddress: input.ip,
      userAgent: input.userAgent, requestId: input.requestId ?? null,
      metadata: { platform: input.platform },
    });
    return ok(await issueTokens(found.identity.id, created.session.id, refreshToken, at));
  }

  async function refresh(input: {
    refreshToken: string;
    ip: string | null;
    userAgent: string | null;
    requestId?: string | null;
  }): Promise<AuthResult<SessionTokens>> {
    const at = now();
    const presented = await store.findRefreshToken(hashRefreshToken(input.refreshToken));
    if (!presented) return fail(AuthErrorCode.SESSION_NOT_FOUND, "Session not found");
    const session = await store.getSession(presented.sessionId);
    if (!session || session.revokedAt) {
      return fail(AuthErrorCode.SESSION_REVOKED, "Session revoked");
    }
    if (at > session.idleExpiresAt || at > session.absoluteExpiresAt) {
      return fail(AuthErrorCode.SESSION_EXPIRED, "Session expired");
    }
    const identity = await store.getIdentity(session.identityId);
    // D-AUTH-08: refresh refuses suspended (and deleted) identities.
    if (!identity || identity.status !== "active") {
      await store.revokeSession(session.id, "identity_not_active", at);
      return fail(AuthErrorCode.ACCOUNT_SUSPENDED, "Account is suspended");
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
      return fail(AuthErrorCode.REFRESH_REUSE_DETECTED, "Refresh token reuse detected");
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
      await store.retireRefreshToken(replacement.id, at);
      const next = generateRefreshToken();
      await store.rotateRefreshToken({ presentedId: presented.id, newTokenHash: hashRefreshToken(next), now: at });
      return ok(await issueTokens(session.identityId, session.id, next, at));
    }
    const next = generateRefreshToken();
    await store.rotateRefreshToken({ presentedId: presented.id, newTokenHash: hashRefreshToken(next), now: at });
    return ok(await issueTokens(session.identityId, session.id, next, at));
  }

  async function findReplacement(parentId: string) {
    // Store port resolves children via getRefreshToken scans in the
    // drizzle adapter; the in-memory store indexes by parent. The
    // service asks through a narrow optional capability.
    const s = store as typeof store & {
      findRefreshTokenByParent?: (id: string) => Promise<import("./types.js").RefreshTokenRecord | null>;
    };
    return s.findRefreshTokenByParent ? s.findRefreshTokenByParent(parentId) : null;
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

  /** Session row checked on every request: revocation is immediate. */
  async function requireAuth(accessToken: string): Promise<
    AuthResult<{ identityId: string; sessionId: string }>
  > {
    const claims = verifyAccessToken(keys.accessTokenKey, accessToken, now());
    if (!claims) return fail(AuthErrorCode.SESSION_NOT_FOUND, "Session not found");
    const session = await store.getSession(claims.sid);
    if (!session || session.identityId !== claims.sub) {
      return fail(AuthErrorCode.SESSION_NOT_FOUND, "Session not found");
    }
    if (session.revokedAt) return fail(AuthErrorCode.SESSION_REVOKED, "Session revoked");
    const at = now();
    if (at > session.idleExpiresAt || at > session.absoluteExpiresAt) {
      return fail(AuthErrorCode.SESSION_EXPIRED, "Session expired");
    }
    const identity = await store.getIdentity(session.identityId);
    if (!identity || identity.status !== "active") {
      return fail(AuthErrorCode.ACCOUNT_SUSPENDED, "Account is suspended");
    }
    return ok({ identityId: session.identityId, sessionId: session.id });
  }

  /** D-AUTH-08: suspension revokes all sessions in the same step. */
  async function suspendIdentity(identityId: string): Promise<AuthResult<true>> {
    const at = now();
    const updated = await store.setIdentityStatus(identityId, "suspended", at);
    if (!updated) return fail(AuthErrorCode.SESSION_NOT_FOUND, "Identity not found");
    await store.revokeAllSessions(identityId, "suspended", at);
    return ok(true);
  }

  return { signIn, refresh, signOut, requireAuth, suspendIdentity };
}
export type AuthService = ReturnType<typeof createAuthService>;
