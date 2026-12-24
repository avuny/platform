import { randomUUID } from "node:crypto";
import type { OtpChallengeRecord } from "../otp/ports.js";
import { AuthAuditEvent, type AuditEventInput, type Identity, type SessionRecord } from "../types.js";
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
}) {
  const identities = deps.identities ?? new Map<string, Identity>();
  const identifiers = new Map<string, string>();
  const passwords = new Map<string, string>();
  const sessions = deps.sessions ?? new Map<string, SessionRecord>();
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

      // Step 2/3: the unique index decides, not a pre-check.
      if (identifiers.has(account.identifierNormalised)) {
        audit.push({
          eventType: AuthAuditEvent.SIGN_UP, outcome: "failure",
          identifierHmac: proof.identifierHmac, keyVersion: auditBase.keyVersion,
          ipAddress: account.ip, userAgent: account.userAgent,
          requestId: auditBase.requestId,
          metadata: { ...auditBase.metadata, reason: "duplicate" },
        });
        return { kind: "duplicate" };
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
      identifiers.set(account.identifierNormalised, identity.id);
      passwords.set(identity.id, account.passwordHash);
      sessions.set(session.id, session);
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
    passwordHashOf: (identityId: string) => passwords.get(identityId) ?? null,
    identifierOwner: (normalised: string) => identifiers.get(normalised) ?? null,
    isProofConsumed: (id: string) => Boolean(challenges.get(id)?.consumedAt),
  };
}
