import type {
  AuditEventInput,
  Identity,
  IdentifierRecord,
  RefreshTokenRecord,
  SessionRecord,
} from "./types.js";

// Internal ports (plan 5.2). ./drizzle is the only production
// implementation; ./testing provides the in-memory one. Atomicity
// contract: reserveThrottle is a conditional upsert, refresh rotation
// runs under a session-row lock, session creation re-checks identity
// status + security_version under lock (plan 4.1-4.3).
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
  findRefreshToken(tokenHash: string): Promise<RefreshTokenRecord | null>;
  getRefreshToken(id: string): Promise<RefreshTokenRecord | null>;
  rotateRefreshToken(input: {
    presentedId: string;
    newTokenHash: string;
    now: Date;
  }): Promise<RefreshTokenRecord>;
  retireRefreshToken(id: string, now: Date): Promise<void>;
  revokeSession(sessionId: string, reason: string, now: Date): Promise<void>;
  revokeAllSessions(identityId: string, reason: string, now: Date): Promise<number>;
  setIdentityStatus(
    identityId: string,
    status: Identity["status"],
    now: Date,
  ): Promise<Identity | null>;
  touchLastSignIn(identityId: string, now: Date): Promise<void>;
  /** Books updateUserLastActive on refresh. */
  touchLastActive(identityId: string, now: Date): Promise<void>;
  /** Books updateUserPassword: rehash-on-sign-in target (#1641). */
  updatePasswordHash(identityId: string, hash: string): Promise<void>;
  writeAudit(event: AuditEventInput): Promise<void>;
}

export interface AuthKeys {
  /** Versioned HMAC key for identifier/throttle/audit correlation. */
  identifierHmacKey: string;
  keyVersion: number;
  /** Access-token signing key; kid enables rotation (plan 4.6). */
  accessTokenKey: string;
  accessTokenKid: string;
}

export interface AuthDeps {
  store: AuthStore;
  keys: AuthKeys;
  now?: () => Date;
  /** Injectable for the dummy-hash service-level test. */
  verifyPassword?: (password: string, stored: string) => Promise<boolean>;
}
