import type { OtpPurpose } from "../crypto/otp.js";
import type { IdentifierType } from "../rules.js";
import type { Identity, SessionRecord } from "../types.js";

export type RedeemSignUpOutcome =
  | { kind: "created"; identity: Identity; session: SessionRecord }
  | { kind: "duplicate" }
  | { kind: "proof_invalid" };

export interface RedeemSignUpInput {
  proof: {
    challengeId: string;
    /** SIGN_UP only. Enforced in the same statement as the consume. */
    purpose: OtpPurpose;
    /** Purpose-prefixed HMAC of the submitted identifier (binding.ts). */
    identifierHmac: string;
  };
  account: {
    identifierType: IdentifierType;
    identifierNormalised: string;
    passwordHash: string;
    platform: SessionRecord["platform"];
    idleExpiresAt: Date;
    absoluteExpiresAt: Date;
    refreshTokenHash: string;
    ip: string | null;
    userAgent: string | null;
  };
  audit: {
    keyVersion: number;
    requestId: string | null;
    metadata: Record<string, unknown>;
  };
  now: Date;
}

/**
 * Sign-up port (plan §4.1, review finding 2). One method, because the
 * work is one transaction: proof consume, identity, identifier,
 * credential, session and the `auth.sign_up` row commit together or not
 * at all. Three separate calls could not be joined by any Drizzle
 * implementation behind the schema decision, and a crash between them
 * would spend a proof without creating an account.
 *
 * The implementation owes exactly this:
 * 1. Conditionally consume the challenge in one statement: id, purpose
 *    and identifier binding must all match, and the row must be verified
 *    and unspent. No row matched -> `proof_invalid`, nothing written.
 *    Expiry is the proof's, not the row's: the row's `expiresAt` is the
 *    *code* TTL (10 min) while the proof lives 15 min and `verifyProof`
 *    already enforces that. Checking the row here would truncate a
 *    proof the user was promised to its code's lifetime, so the store
 *    must not check it.
 * 2. Insert identity, identifier, credential, session. The identifier
 *    insert is `ON CONFLICT DO NOTHING`: the unique index, not a
 *    pre-check, decides the race.
 * 3. Conflict -> `duplicate`. The consume still commits (ruled
 *    behaviour: a proof that survives a duplicate attempt is a guessing
 *    surface for an identifier that already exists), the account writes
 *    roll back to their savepoint, and an `auth.sign_up` row is written
 *    with `outcome: "failure"` and `metadata.reason: "duplicate"`.
 * 4. Success -> `auth.sign_up` with `outcome: "success"`, then commit.
 */
export interface SignUpStore {
  redeemSignUp(input: RedeemSignUpInput): Promise<RedeemSignUpOutcome>;
}
