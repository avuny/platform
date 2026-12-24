import { randomUUID } from "node:crypto";
import type { AuditEventInput, Identity, SessionRecord } from "../types.js";
import type { SignUpStore } from "./ports.js";

// In-memory sign-up store for tests. The real one is a transaction
// behind decision 1; this models the same decisions: a duplicate
// identifier is a typed result, and the proof consume is conditional.
export function createMemorySignUpStore() {
  const identities = new Map<string, Identity>();
  const identifiers = new Map<string, string>(); // normalised -> identityId
  const passwords = new Map<string, string>();
  const sessions = new Map<string, SessionRecord>();
  const audit: AuditEventInput[] = [];
  const verifiedProofs = new Set<string>();
  const consumedProofs = new Set<string>();

  const store: SignUpStore = {
    async createAccount(input) {
      if (identifiers.has(input.identifierNormalised)) return { kind: "duplicate" };
      const identity: Identity = {
        id: randomUUID(), status: "active", securityVersion: 1,
        lastSignInAt: input.now, lastActiveAt: input.now, deletedAt: null,
      };
      identities.set(identity.id, identity);
      identifiers.set(input.identifierNormalised, identity.id);
      passwords.set(identity.id, input.passwordHash);
      const session: SessionRecord = {
        id: randomUUID(), identityId: identity.id, platform: input.platform,
        idleExpiresAt: input.idleExpiresAt, absoluteExpiresAt: input.absoluteExpiresAt,
        revokedAt: null, revokeReason: null, ip: input.ip,
        userAgent: input.userAgent, createdAt: input.now,
      };
      sessions.set(session.id, session);
      return { kind: "created", identity, session };
    },
    async consumeSignUpProof(id) {
      if (!verifiedProofs.has(id) || consumedProofs.has(id)) return false;
      consumedProofs.add(id);
      return true;
    },
    async writeAudit(event) { audit.push(event); },
  };

  return {
    store,
    audit,
    passwordHashOf: (identityId: string) => passwords.get(identityId) ?? null,
    identifiers,
    sessions,
    /** A proof the OTP service has verified; sign-up may spend it once. */
    markProofVerified(id: string) { verifiedProofs.add(id); },
    isProofConsumed: (id: string) => consumedProofs.has(id),
  };
}
