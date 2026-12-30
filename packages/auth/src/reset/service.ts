import { hashPassword } from "../crypto/password.js";
import { identifierBinding } from "../binding.js";
import { verifyProof, type OtpPurpose } from "../crypto/otp.js";
import { AuthErrorCode, fail, ok, type AuthResult } from "../errors.js";
import { classifyIdentifier, validatePassword } from "../rules.js";
import type { AuthStore } from "../ports.js";
import { AuthAuditEvent } from "../types.js";

// S3 reset (issue #12, plan 4.4 FORGET_PASSWORD). The forgot-password flow
// issues a proof for an identifier; this service redeems it. The order is the
// ruling's, not a preference:
//
// 1. the proof is verified and must be a FORGET_PASSWORD proof;
// 2. the new password is validated before anything is spent, so a weak one is
//    422 and leaves the proof usable (D-AUTH-05);
// 3. the identity behind the identifier is read for its security version;
// 4. the store writes the new hash and revokes every session in one
//    transaction, conditional on that version (S3 criterion 1, "reset revokes
//    all").
//
// A proof that is invalid, expired, mistyped, or issued for another purpose is
// one answer. An identifier with no account is answered the same way: the
// proof only exists for an identifier the OTP send accepted, so a missing
// account here is a proof that no longer matches the world, not an oracle.

/** The one purpose a reset proof may carry, in one place. */
const FORGET_PASSWORD_PURPOSE = "FORGET_PASSWORD" satisfies OtpPurpose;

export interface ResetKeys {
  /** Same key the OTP service hashes destinations with. */
  otpSecret: string;
  keyVersion: number;
  /** Same proof secret and kid the OTP service signs with. */
  proofSecret: string;
  proofKid: string;
}

export interface ResetInput {
  verificationToken: string;
  identifier: string;
  newPassword: string;
  ip: string | null;
  userAgent: string | null;
  requestId?: string | null;
}

export function createResetService(deps: {
  store: AuthStore;
  keys: ResetKeys;
  now?: () => Date;
}) {
  const now = deps.now ?? (() => new Date());
  const { store, keys } = deps;

  async function resetPassword(input: ResetInput): Promise<AuthResult<{ revoked: number }>> {
    const at = now();
    const proof = verifyProof(keys.proofSecret, input.verificationToken, at);
    if (!proof || proof.purpose !== FORGET_PASSWORD_PURPOSE) {
      return fail(AuthErrorCode.VERIFICATION_TOKEN_INVALID);
    }
    const classified = classifyIdentifier(input.identifier);
    if (!classified) return fail(AuthErrorCode.VERIFICATION_TOKEN_INVALID);
    // The proof is a claim about ONE identifier: the OTP service minted that
    // challenge's binding into it. Compare the binding with the identifier the
    // request names, or a proof minted for an address the caller controls
    // resets any account whose address they know, and ends its sessions. The
    // formula comes from ../binding.js, the one home for it, so this path
    // cannot drift from sign-up and identifier removal (P0, review at a96e1032).
    if (
      identifierBinding(keys.otpSecret, FORGET_PASSWORD_PURPOSE, input.identifier) !==
      proof.identifier
    ) {
      return fail(AuthErrorCode.VERIFICATION_TOKEN_INVALID);
    }

    // D-AUTH-05: validated before the proof is redeemed, so a weak password
    // costs the caller nothing and the same proof still works afterwards.
    const weak = validatePassword(input.newPassword);
    if (!weak.ok) return weak;

    const found = await store.findIdentifier(classified.type, classified.valueNormalised);
    if (!found) return fail(AuthErrorCode.VERIFICATION_TOKEN_INVALID);
    // A FORGET_PASSWORD proof is only as good as the address it was delivered
    // to. An unverified identifier is the one address nobody has shown they
    // own, so redeeming a proof minted for it would hand the account to
    // whoever typed it in. Refused with the same answer as a forged proof, so
    // this cannot be used to learn whether an address is attached to an
    // account (gate 8219804926, finding 2).
    if (found.identifier.verifiedAt === null) {
      return fail(AuthErrorCode.VERIFICATION_TOKEN_INVALID);
    }

    const hash = await hashPassword(input.newPassword);
    const outcome = await store.resetPasswordRevokingAll({
      identityId: found.identity.id,
      expectedSecurityVersion: found.identity.securityVersion,
      hash,
      now: at,
      // Plan 4.4: the proof is single use, so the store spends it in the same
      // transaction as the write. `proof.identifier` is the binding this path
      // already compared above, so the consume is conditional on the same
      // purpose and identifier the mint used. Every refusal above returned
      // before this point, so a weak password or a missing account leaves the
      // proof usable.
      proof: {
        challengeId: proof.jti,
        purpose: FORGET_PASSWORD_PURPOSE,
        identifierHmac: proof.identifier,
      },
      event: {
        eventType: AuthAuditEvent.PASSWORD_RESET,
        outcome: "success",
        subjectIdentityId: found.identity.id,
        ipAddress: input.ip,
        userAgent: input.userAgent,
        requestId: input.requestId ?? null,
      },
    });
    // A lost race is not the caller's fault and not a wrong proof: the
    // credential decision was taken against a version that has since moved,
    // so the proof is no longer usable and the caller requests a new code.
    if (outcome === "version_conflict") return fail(AuthErrorCode.VERIFICATION_TOKEN_INVALID);
    // Already spent: the same answer as a forged proof, because that is what
    // a replayed proof is.
    if (outcome === "proof_invalid") return fail(AuthErrorCode.VERIFICATION_TOKEN_INVALID);
    return ok(outcome);
  }

  return { resetPassword };
}
export type ResetService = ReturnType<typeof createResetService>;
