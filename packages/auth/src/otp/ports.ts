import type { OtpPurpose } from "../crypto/otp.js";
import type { AuditEventInput } from "../types.js";

// OTP ports (plan 4.4, ruling 7967784448 §2). The store owes the same
// atomicity discipline as AuthStore: reservations are conditional
// upserts, closing the pending challenge and inserting the new one is
// one transaction, attempt counting is an atomic increment, and a proof
// is consumed by a conditional update that can succeed exactly once.
export interface OtpChallengeRecord {
  id: string;
  purpose: OtpPurpose;
  identifierHmac: string;
  codeHmac: string;
  keyVersion: number;
  identityId: string | null;
  sessionId: string | null;
  attempts: number;
  maxAttempts: number;
  expiresAt: Date;
  verifiedAt: Date | null;
  consumedAt: Date | null;
  createdAt: Date;
}

export interface OtpStore {
  /**
   * Atomic counter reservation before any comparison (ruling §2 point 2):
   * a conditional upsert that returns false at the cap. Scope "ip" is
   * never cleared; "identifier" is cleared on a successful verify.
   */
  reserveSend(
    scope: "identifier" | "ip",
    keyHmac: string,
    windowStart: Date,
    cap: number,
  ): Promise<boolean>;
  /** Give a reservation back when the request never reached a comparison. */
  releaseSend(scope: "identifier" | "ip", keyHmac: string, windowStart: Date): Promise<void>;
  /** Most recent challenge for cooldown, live or not. */
  lastChallengeAt(identifierHmac: string, purpose: OtpPurpose): Promise<Date | null>;
  /**
   * One transaction: close the pending challenge for this identifier and
   * purpose (the partial unique index enforces one), then insert.
   */
  createChallenge(input: {
    /** Caller-generated so the code hash can be bound to it up front. */
    id: string;
    purpose: OtpPurpose;
    identifierHmac: string;
    codeHmac: string;
    keyVersion: number;
    identityId: string | null;
    sessionId: string | null;
    maxAttempts: number;
    expiresAt: Date;
    now: Date;
  }): Promise<OtpChallengeRecord>;
  findChallenge(id: string): Promise<OtpChallengeRecord | null>;
  /** Atomic increment; returns the new attempt count. */
  incrementAttempts(id: string, now: Date): Promise<number>;
  /**
   * Conditional verified transition: true only for the call that moved
   * the row from unverified to verified, so concurrent verifies can
   * issue at most one proof (D-AUTH-07).
   */
  markVerified(id: string, now: Date): Promise<boolean>;
  /** Close a challenge: spent, superseded, or killed. */
  consumeChallenge(id: string, now: Date): Promise<void>;
  /**
   * Conditional single-use consume for a proof (D-AUTH-07): true only
   * for the call that consumes a verified, unconsumed challenge whose
   * purpose and identity/session binding match. The binding is part of
   * the statement, not a check before it, so a proof for one purpose
   * cannot consume a challenge for another. Drizzle:
   * `UPDATE otp_challenges SET consumed_at = $now WHERE id = $id AND
   * verified_at IS NOT NULL AND consumed_at IS NULL AND purpose = $p
   * AND ($identity IS NULL OR identity_id = $identity) AND ($session IS
   * NULL OR session_id = $session) RETURNING id`.
   */
  consumeProof(input: {
    id: string;
    purpose: OtpPurpose;
    identityId: string | null;
    sessionId: string | null;
    now: Date;
  }): Promise<boolean>;
  writeAudit(event: AuditEventInput): Promise<void>;
}

export interface OtpDeliveryInput {
  to: string;
  code: string;
  purpose: OtpPurpose;
  lang?: string;
}

/**
 * Delivery port. The ruling puts the send after the response (point 3),
 * so this is called by the route layer once the response is on its way;
 * a throw means the code never arrived, and the caller voids the
 * challenge so it cannot be guessed against later.
 */
export interface OtpDelivery {
  send(input: OtpDeliveryInput): Promise<void>;
}
