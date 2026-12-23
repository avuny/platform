import crypto from "node:crypto";
import {
  generateOtpCode,
  hashOtpCode,
  signProof,
  verifyOtpHash,
  type OtpPurpose,
} from "../crypto/otp.js";
import { hmacHex } from "../crypto/tokens.js";
import { AuthErrorCode, fail, ok, type AuthResult } from "../errors.js";
import { normalizeIdentifier } from "../rules.js";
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
  const identifierKey = (value: string) => hmacHex(keys.otpSecret, normalizeIdentifier(value));
  const ipKey = (ip: string | null) => hmacHex(keys.otpSecret, `ip:${ip ?? "unknown"}`);

  async function issue(input: IssueOtpInput): Promise<AuthResult<IssueOtpResult>> {
    const at = now();
    const ws = hourWindow(at);
    const idKey = identifierKey(input.identifier);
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

    const last = await store.lastChallengeAt(idKey, input.purpose);
    if (last && at.getTime() - last.getTime() < otpPolicy.resendCooldownSeconds * 1000) {
      return fail(AuthErrorCode.OTP_RESEND_TOO_SOON);
    }

    const code = generateOtpCode();
    // The id is generated here, not by the store, so the code hash can be
    // bound to it before the row exists (books hashOtpCode contract).
    const challengeId = crypto.randomUUID();
    const expiresAt = new Date(at.getTime() + otpPolicy.codeTtlSeconds * 1000);
    const challenge = await store.createChallenge({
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
    });

    await store.writeAudit({
      eventType: AuthAuditEvent.OTP_SENT, outcome: "success",
      subjectIdentityId: input.identityId ?? null, sessionId: input.sessionId ?? null,
      identifierHmac: idKey, keyVersion: keys.keyVersion, ipAddress: input.ip,
      userAgent: input.userAgent, requestId: input.requestId ?? null,
      metadata: { purpose: input.purpose },
    });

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
    if (challenge.expiresAt.getTime() < at.getTime()) return fail(AuthErrorCode.OTP_EXPIRED);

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

    await store.markVerified(challenge.id, at);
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
    identityId?: string | null;
    sessionId?: string | null;
  }): Promise<AuthResult<true>> {
    const consumed = await store.consumeProof(input.challengeId, now());
    if (!consumed) return fail(AuthErrorCode.VERIFICATION_TOKEN_INVALID);
    return ok(true);
  }

  return { issue, verify, consumeProof };
}

export type OtpService = ReturnType<typeof createOtpService>;
