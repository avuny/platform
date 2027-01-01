import crypto from "node:crypto";
import {
  generateOtpCode,
  hashOtpCode,
  signProof,
  verifyOtpHash,
  type OtpPurpose,
} from "../crypto/otp.js";
import { identifierBinding } from "../binding.js";
import { hmacHex } from "../crypto/tokens.js";
import { AuthErrorCode, fail, ok, type AuthResult } from "../errors.js";
import { AuthAuditEvent } from "../types.js";
import { otpPolicy } from "./policy.js";
import type { OtpStore } from "./ports.js";

export interface OtpKeys {
  /** HMAC key for codes and identifiers; versioned (plan 4.6). */
  otpSecret: string;
  keyVersion: number;
  /** Separate secret and kid for proofs, never the access-token key. */
  proofSecret: string;
  proofKid: string;
}

export interface IssueOtpInput {
  purpose: OtpPurpose;
  identifier: string;
  identityId?: string | null;
  sessionId?: string | null;
  ip: string | null;
  userAgent: string | null;
  requestId?: string | null;
}

export interface IssueOtpResult {
  challengeId: string;
  expiresAt: string;
  resendAvailableAt: string;
  /** Handed to the delivery port, never to a response body. */
  code: string;
  identifier: string;
}

const hourWindow = (now: Date) =>
  new Date(Math.floor(now.getTime() / 3_600_000) * 3_600_000);

/**
 * Issue, verify and consume OTP challenges (plan 4.4, ruling §2).
 * Order is the ruling's: reserve both counters before any comparison,
 * close-then-insert in one store transaction, verify after the attempt
 * is counted, and a proof that is single-use by conditional consume.
 */
export function createOtpService(deps: {
  store: OtpStore;
  keys: OtpKeys;
  now?: () => Date;
}) {
  const now = deps.now ?? (() => new Date());
  const { store, keys } = deps;
  // B3: the send cap is per identifier *and purpose* (books), so the
  // purpose is part of the counter key.
  // The formula is shared with sign-up (binding.ts): this value is both
  // the counter key and the proof's identifier binding, so it cannot be
  // computed twice.
  const identifierKey = (value: string, purpose: OtpPurpose) =>
    identifierBinding(keys.otpSecret, purpose, value);
  const ipKey = (ip: string | null) => hmacHex(keys.otpSecret, `ip:${ip ?? "unknown"}`);

  async function issue(input: IssueOtpInput): Promise<AuthResult<IssueOtpResult>> {
    const at = now();
    const ws = hourWindow(at);
    const idKey = identifierKey(input.identifier, input.purpose);
    const ip = ipKey(input.ip);
    const idOk = await store.reserveSend("identifier", idKey, ws, otpPolicy.identifierSendCapPerHour);
    const ipOk = await store.reserveSend("ip", ip, ws, otpPolicy.ipSendCapPerHour);
    if (!idOk || !ipOk) {
      // The attempt was rejected before any code was generated, so the
      // identifier reservation is given back; the IP one stays, so a
      // spray across identifiers still counts somewhere.
      if (idOk) await store.releaseSend("identifier", idKey, ws);
      return fail(AuthErrorCode.OTP_RATE_LIMITED);
    }

    const code = generateOtpCode();
    // The id is generated here, not by the store, so the code hash can be
    // bound to it before the row exists (books hashOtpCode contract).
    const challengeId = crypto.randomUUID();
    const expiresAt = new Date(at.getTime() + otpPolicy.codeTtlSeconds * 1000);
    // The cooldown is decided inside the store's transaction, under the
    // identifier lock: a check here would be read-then-create, and two
    // concurrent sends would both pass it (plan 4.4 requires it atomic).
    const created = await store.createChallenge({
      id: challengeId,
      purpose: input.purpose,
      identifierHmac: idKey,
      codeHmac: hashOtpCode(keys.otpSecret, challengeId, code),
      keyVersion: keys.keyVersion,
      identityId: input.identityId ?? null,
      sessionId: input.sessionId ?? null,
      maxAttempts: otpPolicy.maxAttempts,
      expiresAt,
      now: at,
      cooldownSeconds: otpPolicy.resendCooldownSeconds,
    });
    if (created.kind === "too_soon") {
      // B4: a resend click inside the cooldown is not a send, so it must
      // not burn either reservation: repeated clicks would otherwise
      // exhaust the hourly caps with one actual code.
      await store.releaseSend("identifier", idKey, ws);
      await store.releaseSend("ip", ip, ws);
      return fail(AuthErrorCode.OTP_RESEND_TOO_SOON);
    }
    const challenge = created.challenge;

    // B5: no success audit here. `otp.sent` is written by confirmSent,
    // after delivery actually happened; a send that fails voids the
    // challenge and never leaves a row claiming a send that did not.

    return ok({
      challengeId: challenge.id,
      expiresAt: expiresAt.toISOString(),
      resendAvailableAt: new Date(at.getTime() + otpPolicy.resendCooldownSeconds * 1000).toISOString(),
      code,
      identifier: input.identifier,
    });
  }

  async function verify(input: {
    challengeId: string;
    code: string;
    ip: string | null;
    userAgent: string | null;
    requestId?: string | null;
  }): Promise<AuthResult<{ verificationToken: string; expiresAt: string }>> {
    const at = now();
    const challenge = await store.findChallenge(input.challengeId);
    if (!challenge) return fail(AuthErrorCode.OTP_INVALID);
    if (challenge.consumedAt) return fail(AuthErrorCode.OTP_EXPIRED);
    // B1 (D-AUTH-07): a verified challenge cannot verify again, so it
    // never re-issues a proof.
    if (challenge.verifiedAt) return fail(AuthErrorCode.OTP_EXPIRED);
    if (challenge.expiresAt.getTime() <= at.getTime()) return fail(AuthErrorCode.OTP_EXPIRED);

    // The attempt is counted before the comparison (ruling §2 point 2).
    const attempts = await store.incrementAttempts(challenge.id, at);
    if (attempts > challenge.maxAttempts) {
      await store.consumeChallenge(challenge.id, at);
      return fail(AuthErrorCode.OTP_ATTEMPTS_EXCEEDED);
    }

    const valid = verifyOtpHash(keys.otpSecret, challenge.id, input.code, challenge.codeHmac);
    if (!valid) {
      await store.writeAudit({
        eventType: AuthAuditEvent.OTP_VERIFY_FAILED, outcome: "failure",
        subjectIdentityId: challenge.identityId, sessionId: challenge.sessionId,
        identifierHmac: challenge.identifierHmac, keyVersion: keys.keyVersion,
        ipAddress: input.ip, userAgent: input.userAgent,
        requestId: input.requestId ?? null,
        metadata: { purpose: challenge.purpose, attempts },
      });
      if (attempts >= challenge.maxAttempts) {
        await store.consumeChallenge(challenge.id, at);
        return fail(AuthErrorCode.OTP_ATTEMPTS_EXCEEDED);
      }
      return fail(AuthErrorCode.OTP_INVALID);
    }

    // Conditional: under concurrent verifies only one moves the row, so
    // only one proof is issued.
    if (!(await store.markVerified(challenge.id, at))) {
      return fail(AuthErrorCode.OTP_EXPIRED);
    }
    const proof = signProof(
      keys.proofSecret,
      keys.proofKid,
      {
        jti: challenge.id,
        purpose: challenge.purpose,
        identifier: challenge.identifierHmac, // the binding value the caller must match
        ...(challenge.identityId ? { sub: challenge.identityId } : {}),
        ...(challenge.sessionId ? { sid: challenge.sessionId } : {}),
      },
      otpPolicy.proofTtlSeconds,
      at,
    );
    return ok({ verificationToken: proof.token, expiresAt: proof.expiresAt });
  }

  /**
   * Redeem a proof for its purpose and binding (D-AUTH-07: a verified
   * challenge cannot verify again and never re-issues a proof). The
   * conditional consume is what makes that true under concurrency.
   */
  async function consumeProof(input: {
    challengeId: string;
    purpose: OtpPurpose;
    /** Required (#412): a generic proof spend is always identity-bound. */
    identityId: string;
    sessionId?: string | null;
  }): Promise<AuthResult<true>> {
    // Plan 4.4: re-auth is bound to identity AND session. A re-auth
    // spend presenting no session is refused at the boundary, before
    // the store, so a sessionless REAUTHENTICATE challenge can never
    // be spent by matching null against null (#412 gate F1). The
    // store predicates below enforce the same rule in the statement.
    if (input.purpose === "REAUTHENTICATE" && !input.sessionId) {
      return fail(AuthErrorCode.VERIFICATION_TOKEN_INVALID);
    }
    // B2/#412: the binding is enforced inside the conditional consume,
    // so a proof for one purpose, identity or session cannot spend a
    // challenge for another, and no caller can spend unbound by omitting
    // the identity. Sign-up never comes through here: it redeems via
    // its dedicated purpose-bound flow. A mismatch is indistinguishable
    // from an invalid proof.
    const consumed = await store.consumeProof({
      id: input.challengeId,
      purpose: input.purpose,
      identityId: input.identityId,
      sessionId: input.sessionId ?? null,
      now: now(),
    });
    if (!consumed) return fail(AuthErrorCode.VERIFICATION_TOKEN_INVALID);
    return ok(true);
  }

  /** Delivery succeeded: this is when `otp.sent` is written (B5). */
  async function confirmSent(input: {
    challengeId: string;
    purpose: OtpPurpose;
    identifier: string;
    identityId?: string | null;
    sessionId?: string | null;
    ip: string | null;
    userAgent: string | null;
    requestId?: string | null;
  }): Promise<void> {
    await store.writeAudit({
      eventType: AuthAuditEvent.OTP_SENT, outcome: "success",
      subjectIdentityId: input.identityId ?? null, sessionId: input.sessionId ?? null,
      identifierHmac: identifierKey(input.identifier, input.purpose),
      keyVersion: keys.keyVersion, ipAddress: input.ip,
      userAgent: input.userAgent, requestId: input.requestId ?? null,
      metadata: { purpose: input.purpose },
    });
  }

  /**
   * Delivery failed: void the challenge so a code that never arrived
   * cannot be guessed against, and record the failure rather than a send.
   */
  async function failSend(input: {
    challengeId: string;
    purpose: OtpPurpose;
    identifier: string;
    ip: string | null;
    userAgent: string | null;
    requestId?: string | null;
  }): Promise<void> {
    const at = now();
    await store.consumeChallenge(input.challengeId, at);
    await store.writeAudit({
      eventType: AuthAuditEvent.OTP_SENT, outcome: "failure",
      identifierHmac: identifierKey(input.identifier, input.purpose),
      keyVersion: keys.keyVersion, ipAddress: input.ip,
      userAgent: input.userAgent, requestId: input.requestId ?? null,
      metadata: { purpose: input.purpose, reason: "delivery_failed" },
    });
  }

  /**
   * The decoy: a challenge exists for a destination this policy will not
   * deliver to (unknown or unverified), so the answer stays identical to a real
   * send and the challenge stays live - it must, or the verify response would
   * give the distinction away. What must NOT stay invisible is the spray: a run
   * of decoys against addresses that do not exist is an attack, and an operator
   * has to be able to see it. The audit row carries the reason that names it,
   * and nothing in the HTTP response does.
   */
  async function recordDecoy(input: {
    purpose: OtpPurpose;
    identifier: string;
    ip: string | null;
    userAgent: string | null;
    requestId?: string | null;
  }): Promise<void> {
    await store.writeAudit({
      eventType: AuthAuditEvent.OTP_SENT, outcome: "failure",
      identifierHmac: identifierKey(input.identifier, input.purpose),
      keyVersion: keys.keyVersion, ipAddress: input.ip,
      userAgent: input.userAgent, requestId: input.requestId ?? null,
      metadata: { purpose: input.purpose, reason: "decoy_not_delivered" },
    });
  }

  return { issue, verify, consumeProof, confirmSent, failSend, recordDecoy };
}

export type OtpService = ReturnType<typeof createOtpService>;
