import { randomUUID } from "node:crypto";
import type { OtpPurpose } from "../crypto/otp.js";
import type { AuditEventInput } from "../types.js";
import type { OtpChallengeRecord, OtpDelivery, OtpDeliveryInput, OtpStore } from "./ports.js";

// In-memory OTP store for tests (plan 5.1). Production uses the drizzle
// adapter, which owes the same conditions with real statements: the
// conditional reservation, the close-then-insert transaction, the atomic
// increment, and the conditional proof consume.
export function createMemoryOtpStore() {
  const counters = new Map<string, number>();
  const challenges = new Map<string, OtpChallengeRecord>();
  const audit: AuditEventInput[] = [];
  const key = (scope: string, keyHmac: string, ws: Date) => `${scope}:${keyHmac}:${ws.getTime()}`;

  const store: OtpStore = {
    async reserveSend(scope, keyHmac, ws, cap) {
      const k = key(scope, keyHmac, ws);
      const count = counters.get(k) ?? 0;
      if (count >= cap) return false;
      counters.set(k, count + 1);
      return true;
    },
    async releaseSend(scope, keyHmac, ws) {
      const k = key(scope, keyHmac, ws);
      counters.set(k, Math.max(0, (counters.get(k) ?? 0) - 1));
    },
    async createChallenge(input) {
      // Same decision the drizzle store makes under an advisory lock: this
      // function is synchronous, so the cooldown check and the close-then-
      // insert cannot interleave here.
      if (input.cooldownSeconds > 0) {
        const last = [...challenges.values()]
          .filter((c) => c.identifierHmac === input.identifierHmac && c.purpose === input.purpose)
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
        if (last && input.now.getTime() - last.createdAt.getTime() < input.cooldownSeconds * 1000) {
          return { kind: "too_soon", lastChallengeAt: last.createdAt } as const;
        }
      }
      // Close the pending one first, in the same step (the partial unique
      // index enforces this in Postgres; here it is the same synchronous
      // function).
      for (const c of challenges.values()) {
        if (c.identifierHmac === input.identifierHmac && c.purpose === input.purpose &&
            !c.verifiedAt && !c.consumedAt) {
          c.consumedAt = input.now;
        }
      }
      const row: OtpChallengeRecord = {
        id: input.id,
        purpose: input.purpose as OtpPurpose,
        identifierHmac: input.identifierHmac,
        codeHmac: input.codeHmac,
        keyVersion: input.keyVersion,
        identityId: input.identityId,
        sessionId: input.sessionId,
        attempts: 0,
        maxAttempts: input.maxAttempts,
        expiresAt: input.expiresAt,
        verifiedAt: null,
        consumedAt: null,
        createdAt: input.now,
      };
      challenges.set(row.id, row);
      return { kind: "created", challenge: { ...row } } as const;
    },
    async findChallenge(id) {
      const row = challenges.get(id);
      return row ? { ...row } : null;
    },
    async incrementAttempts(id) {
      const row = challenges.get(id);
      if (!row) throw new Error("challenge not found");
      row.attempts += 1;
      return row.attempts;
    },
    async markVerified(id, now) {
      const row = challenges.get(id);
      if (!row || row.verifiedAt) return false;
      row.verifiedAt = now;
      return true;
    },
    async consumeChallenge(id, now) {
      const row = challenges.get(id);
      if (row && !row.consumedAt) row.consumedAt = now;
    },
    async consumeProof({ id, purpose, identityId, sessionId, now }) {
      const row = challenges.get(id);
      if (!row || !row.verifiedAt || row.consumedAt) return false;
      // The binding is part of the condition, exactly as the drizzle
      // statement will carry it in its WHERE clause.
      if (row.purpose !== purpose) return false;
      // #412: identity binding is mandatory and exact - an identity-less
      // challenge (sign-up) never matches a generic spend - and the
      // session binding is exact, so omitting the session cannot spend
      // a session-bound challenge.
      if (row.identityId !== identityId) return false;
      if (row.sessionId !== sessionId) return false;
      // Plan 4.4 re-auth fails closed, as in the drizzle statement:
      // a sessionless REAUTHENTICATE challenge spends for nobody.
      if (purpose === "REAUTHENTICATE" && !row.sessionId) return false;
      row.consumedAt = now;
      return true;
    },
    async writeAudit(event) { audit.push(event); },
  };

  return {
    store,
    audit,
    challenges,
    seedChallenge(input: Partial<OtpChallengeRecord> & {
      purpose: OtpPurpose; identifierHmac: string; codeHmac: string;
    }) {
      const row: OtpChallengeRecord = {
        id: randomUUID(), keyVersion: 1, identityId: null, sessionId: null,
        attempts: 0, maxAttempts: 5,
        expiresAt: new Date(Date.now() + 600_000), verifiedAt: null,
        consumedAt: null, createdAt: new Date(), ...input,
      };
      challenges.set(row.id, row);
      return row;
    },
  };
}

/** Delivery sink: the only place a test may read a code from. */
export function createMemoryDelivery() {
  const sent: OtpDeliveryInput[] = [];
  let failNext = false;
  const delivery: OtpDelivery = {
    async send(input) {
      if (failNext) {
        failNext = false;
        throw new Error("delivery failed");
      }
      sent.push(input);
    },
  };
  return { delivery, sent, failNextSend: () => { failNext = true; } };
}
