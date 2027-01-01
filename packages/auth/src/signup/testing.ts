import { randomUUID } from "node:crypto";
import { uuidv7 } from "../ids.js";
import type { OtpChallengeRecord } from "../otp/ports.js";
import {
  AuthAuditEvent, type AuditEventInput, type Identity,
  type IdentifierRecord, type RefreshTokenRecord, type SessionRecord,
} from "../types.js";
import type { RedeemSignUpInput, SignUpStore } from "./ports.js";

// In-memory sign-up store for tests. It models the single transaction the
// port requires: the consume, the account writes and the audit row are
// applied together, and the duplicate case commits the consume while
// rolling the account writes back. A real implementation does this in
// Postgres; this one is synchronous between the check and the writes, so
// it proves the decisions, not atomicity.
export function createMemorySignUpStore(deps: {
  /**
   * The OTP store's challenge rows. In production both stores are the
   * same database, so the redeem reads the row the OTP service wrote;
   * passing the map here is what keeps that true in tests.
   */
  challenges: Map<string, OtpChallengeRecord>;
  /**
   * Shared identity/session rows, as production shares one database
   * with the auth store: pass the same maps to createMemoryAuthStore
   * so `/auth/me` reads the session sign-up minted (issue #83).
   */
  identities?: Map<string, Identity>;
  sessions?: Map<string, SessionRecord>;
  /**
   * Shared identifier/password rows, same one-database argument:
   * pass the same collections to createMemoryAuthStore so sign-in
   * after sign-up reads the rows sign-up wrote (issue #83).
   */
  identifiers?: IdentifierRecord[];
  passwords?: Map<string, string>;
  /**
   * Shared refresh-token rows, same one-database argument: the
   * drizzle redeem inserts the session's first refresh token in the
   * sign-up transaction, so passing the same map to
   * createMemoryAuthStore is what makes refresh after sign-up
   * provable in tests (issue #83).
   */
  refreshTokens?: Map<string, RefreshTokenRecord>;
}) {
  const identities = deps.identities ?? new Map<string, Identity>();
  const identifiers = deps.identifiers ?? [];
  const passwords = deps.passwords ?? new Map<string, string>();
  const sessions = deps.sessions ?? new Map<string, SessionRecord>();
  const refreshTokens = deps.refreshTokens ?? new Map<string, RefreshTokenRecord>();
  const audit: AuditEventInput[] = [];
  const { challenges } = deps;

  const store: SignUpStore = {
    async redeemSignUp(input: RedeemSignUpInput) {
      const { proof, account, audit: auditBase, now } = input;
      const row = challenges.get(proof.challengeId);
      // Step 1: conditional consume. The row must be verified and
      // unspent, and its purpose and binding must match the proof.
      // Expiry is not checked here: the row's expiresAt is the code TTL,
      // the proof's own TTL is longer and verifyProof already enforced
      // it, so checking the row would cut the proof short.
      if (
        !row || !row.verifiedAt || row.consumedAt ||
        row.purpose !== proof.purpose || row.identifierHmac !== proof.identifierHmac
      ) {
        return { kind: "proof_invalid" };
      }
      row.consumedAt = now;

      // Step 2/3: the unique index decides, not a pre-check, and it is
      // on the PAIR: `identity_identifiers_type_value_uidx` is
      // (type, value_normalised). Comparing the value alone would make
      // this harness stricter than Postgres and every duplicate test
      // written against it would assert the wrong behaviour.
      if (
        identifiers.some(
          (i) =>
            i.type === account.identifierType &&
            i.valueNormalised === account.identifierNormalised,
        )
      ) {
        audit.push({
          eventType: AuthAuditEvent.SIGN_UP, outcome: "failure",
          identifierHmac: proof.identifierHmac, keyVersion: auditBase.keyVersion,
          ipAddress: account.ip, userAgent: account.userAgent,
          requestId: auditBase.requestId,
          metadata: { ...auditBase.metadata, reason: "duplicate" },
        });
        return { kind: "duplicate" };
      }

      // The refresh-token hash is unique in Postgres
      // (`auth_refresh_tokens_token_hash_uidx`), and a conflict there
      // is not the duplicate-identifier case: the drizzle redeem only
      // catches DuplicateIdentifier, so the insert error propagates
      // and the whole transaction rolls back, proof consume included.
      // Mirror that: throw, no account writes, proof unconsumed.
      // Checked after the identifier duplicate above because Postgres
      // reaches the identifier insert first and would report the
      // duplicate instead.
      if (
        [...refreshTokens.values()].some(
          (t) => t.tokenHash === account.refreshTokenHash,
        )
      ) {
        row.consumedAt = null;
        throw new Error(
          'duplicate key value violates unique constraint ' +
            '"auth_refresh_tokens_token_hash_uidx"',
        );
      }

      const identity: Identity = {
        id: randomUUID(), status: "active", securityVersion: 1,
        lastSignInAt: now, lastActiveAt: now, deletedAt: null,
      };
      const session: SessionRecord = {
        id: randomUUID(), identityId: identity.id, platform: account.platform,
        idleExpiresAt: account.idleExpiresAt, absoluteExpiresAt: account.absoluteExpiresAt,
        revokedAt: null, revokeReason: null, ip: account.ip,
        userAgent: account.userAgent, createdAt: now,
      };
      identities.set(identity.id, identity);
      identifiers.push({
        // Identifier ids come from the same generator production uses (uuidv7),
        // so both memory twins answer the same id version - a version assertion
        // written against one must not fail against the other.
        id: uuidv7(), identityId: identity.id,
        type: account.identifierType,
        valueNormalised: account.identifierNormalised,
        isPrimary: true, verifiedAt: now,
      });
      passwords.set(identity.id, account.passwordHash);
      sessions.set(session.id, session);
      // The session's first refresh token, as the drizzle redeem
      // inserts it in the same transaction: dropping this row made
      // refresh after sign-up unprovable in every memory suite.
      const refreshToken: RefreshTokenRecord = {
        id: randomUUID(), sessionId: session.id, parentId: null,
        tokenHash: account.refreshTokenHash, usedAt: null, retiredAt: null,
        createdAt: now,
      };
      refreshTokens.set(refreshToken.id, refreshToken);
      audit.push({
        eventType: AuthAuditEvent.SIGN_UP, outcome: "success",
        subjectIdentityId: identity.id, sessionId: session.id,
        identifierHmac: proof.identifierHmac, keyVersion: auditBase.keyVersion,
        ipAddress: account.ip, userAgent: account.userAgent,
        requestId: auditBase.requestId, metadata: auditBase.metadata,
      });
      return { kind: "created", identity, session };
    },
  };

  return {
    store,
    audit,
    identities,
    sessions,
    identifiers,
    passwords,
    refreshTokens,
    passwordHashOf: (identityId: string) => passwords.get(identityId) ?? null,
    identifierOwner: (normalised: string) =>
      identifiers.find((i) => i.valueNormalised === normalised)?.identityId ?? null,
    isProofConsumed: (id: string) => Boolean(challenges.get(id)?.consumedAt),
  };
}
