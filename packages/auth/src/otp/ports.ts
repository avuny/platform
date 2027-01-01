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
  /**
   * One transaction: take the per-identifier-and-purpose lock, re-check the
   * resend cooldown under it, then close the pending challenge and insert.
   *
   * The lock is what makes the cooldown atomic (plan 4.4). Two sends that
   * arrive together are serialised, the loser sees the winner's row and
   * answers `too_soon` - the same answer a sequential second click gets -
   * and no insert can race into the partial unique index. There is no
   * retry: a write is never re-attempted (plan 4.1), and books lets the
   * concurrent race fail by design rather than re-running the insert.
   *
   * `cooldownSeconds: 0` disables the check, for seeding a fixture.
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
    cooldownSeconds: number;
  }): Promise<CreateChallengeOutcome>;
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
   * Conditional single-use consume for a proof (D-AUTH-07, #412): true
   * only for the call that consumes a verified, unconsumed challenge
   * whose purpose, identity and session binding match exactly. The
   * identity is required - there is no unbound generic spend, and a
   * challenge with no identity (sign-up) can never match this statement;
   * sign-up redeems through its dedicated purpose-bound flow instead
   * (`redeemSignUp`). The session binding is exact too: a session-bound
   * challenge (re-auth) spends only when that session is presented, and
   * presenting a session cannot spend a challenge bound to none. A
   * REAUTHENTICATE challenge bound to no session spends for nobody
   * (plan 4.4: re-auth is identity- and session-bound); null/null
   * matching is preserved only for purposes that permit it. The
   * binding is part of the statement, not a check before it, so a proof
   * for one purpose or identity cannot consume a challenge for another.
   * Drizzle: `UPDATE auth_otp_challenges SET consumed_at = $now WHERE
   * id = $id AND verified_at IS NOT NULL AND consumed_at IS NULL AND
   * purpose = $p AND identity_id = $identity AND session_id IS NOT
   * DISTINCT FROM $session AND (purpose <> 'REAUTHENTICATE' OR
   * session_id IS NOT NULL) RETURNING id`.
   */
  consumeProof(input: {
    id: string;
    purpose: OtpPurpose;
    identityId: string;
    sessionId: string | null;
    now: Date;
  }): Promise<boolean>;
  writeAudit(event: AuditEventInput): Promise<void>;
}

/**
 * What the store decided about a send: either the challenge it created, or
 * that the resend cooldown still holds, in which case the caller gives its
 * reservations back and answers OTP_RESEND_TOO_SOON.
 */
export type CreateChallengeOutcome =
  | { kind: "created"; challenge: OtpChallengeRecord }
  | { kind: "too_soon"; lastChallengeAt: Date };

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
