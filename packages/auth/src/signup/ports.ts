import type { IdentifierType } from "../rules.js";
import type { Identity, SessionRecord } from "../types.js";

// Sign-up ports (plan 4.4/4.5, S2). The store owes one transaction:
// identity, primary identifier, password credential, session and the
// auth.sign_up audit row either all exist or none do, and the proof is
// consumed in that same transaction so a crash cannot spend a proof
// without creating the account.
export interface SignUpStore {
  /**
   * Create everything, or nothing. `identity` and `identifier` are
   * conditional on the identifier still being free: a duplicate must
   * come back as `duplicate` rather than as a driver error, because the
   * unique index is the only place the race can be decided.
   */
  createAccount(input: {
    identifierType: IdentifierType;
    identifierNormalised: string;
    passwordHash: string;
    platform: SessionRecord["platform"];
    idleExpiresAt: Date;
    absoluteExpiresAt: Date;
    ip: string | null;
    userAgent: string | null;
    refreshTokenHash: string;
    now: Date;
  }): Promise<
    | { kind: "created"; identity: Identity; session: SessionRecord }
    | { kind: "duplicate" }
  >;
  /**
   * Conditional single-use consume of a SIGN_UP proof. Same contract as
   * the OTP store's: true only for the call that spends it.
   */
  consumeSignUpProof(id: string, now: Date): Promise<boolean>;
  writeAudit(event: import("../types.js").AuditEventInput): Promise<void>;
}
