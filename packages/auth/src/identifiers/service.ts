import { verifyProof } from "../crypto/otp.js";
import { AuthErrorCode, fail, ok, type AuthResult } from "../errors.js";
import type { AuthStore } from "../ports.js";
import { AuthAuditEvent } from "../types.js";
import type { AuthService } from "../service.js";

// S3 identifier removal (issue #12). Two rules meet here and both are the
// criterion's words:
//
// 1. "sensitive actions refused without fresh re-auth": removing a sign-in
//    method requires a REAUTHENTICATE proof, and that proof must be bound to
//    this identity AND to the session making the request, so a proof earned on
//    one device cannot be spent on another.
// 2. "the last sign-in method cannot be removed": the store's guarded removal
//    answers "last" when this is the only verified identifier left, and that
//    answer is refused rather than translated into a silent success.
//
// The parallel case is the store's to prove, not this file's: two removals
// racing for the last two identifiers are serialised in Postgres by the
// advisory lock in removeIdentifierGuarded, and the drizzle race suite shows
// exactly one of them winning.

export interface IdentifierKeys {
  /** Access-token verification, same key and kid sign-in mints with. */
  accessTokenKey: string;
  accessTokenKid: string;
  accessTokenKeys?: Record<string, string>;
  /** Same proof secret the OTP service signs with. */
  proofSecret: string;
  proofKid: string;
  /** Same HMAC key the audit correlation uses. */
  identifierHmacKey: string;
  keyVersion: number;
}

export interface RemoveIdentifierInput {
  accessToken: string;
  identifierId: string;
  /** The proof the caller earned from a REAUTHENTICATE challenge. */
  reauthProof: string | null | undefined;
  ip: string | null;
  userAgent: string | null;
  requestId?: string | null;
}

/** The id column is a uuid; anything else is not a row and not an error to crash on. */
const UUID_SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createIdentifierService(deps: {
  store: AuthStore;
  auth: AuthService;
  keys: IdentifierKeys;
  now?: () => Date;
}) {
  const now = deps.now ?? (() => new Date());
  const { store, auth, keys } = deps;

  async function removeIdentifier(
    input: RemoveIdentifierInput,
  ): Promise<AuthResult<{ removed: true }>> {
    const caller = await auth.requireAuth(input.accessToken);
    if (!caller.ok) return caller;

    // A non-UUID id cannot be a row. Left to the store it reaches Postgres as a
    // malformed uuid (22P02) and surfaces as a 500 instead of the route's
    // declared 422, so the shape is answered here as the same "missing"
    // validation an unknown id gets - one answer either way, no oracle.
    // Pinning the params schema with .uuid() would say the same thing in the
    // contract, but it also drifts the generated OpenAPI snapshot, so the
    // shape lives here until a codegen run can carry the contract change.
    if (!UUID_SHAPE.test(input.identifierId)) return fail(AuthErrorCode.VALIDATION_ERROR);

    const at = now();
    const proof = input.reauthProof
      ? verifyProof(keys.proofSecret, input.reauthProof, at)
      : null;
    // One answer for absent, expired, mistyped, wrong-purpose and
    // wrong-identity proofs: the caller either holds a fresh proof for this
    // identity in this session or the action does not happen.
    if (
      !proof || proof.purpose !== "REAUTHENTICATE" ||
      proof.sub !== caller.data.identityId || proof.sid !== caller.data.sessionId
    ) {
      return fail(AuthErrorCode.VERIFICATION_TOKEN_INVALID);
    }

    const outcome = await store.removeIdentifierGuarded({
      identityId: caller.data.identityId,
      identifierId: input.identifierId,
      // Plan 4.4: one re-auth proof authorises one sensitive action. The store
      // spends it in the same transaction as the delete, after the missing and
      // last-method refusals, so those change nothing and leave it usable.
      proof: {
        challengeId: proof.jti,
        purpose: "REAUTHENTICATE",
        identifierHmac: proof.identifier,
      },
      now: at,
      event: {
        eventType: AuthAuditEvent.IDENTIFIER_REMOVED,
        outcome: "success",
        subjectIdentityId: caller.data.identityId,
        ipAddress: input.ip,
        userAgent: input.userAgent,
        requestId: input.requestId ?? null,
        keyVersion: keys.keyVersion,
      },
    });
    if (outcome === "last") return fail(AuthErrorCode.LAST_IDENTIFIER);
    if (outcome === "missing") return fail(AuthErrorCode.VALIDATION_ERROR);
    // Already spent: the same answer as a forged proof.
    if (outcome === "proof_invalid") return fail(AuthErrorCode.VERIFICATION_TOKEN_INVALID);
    return ok({ removed: true });
  }

  return { removeIdentifier };
}
export type IdentifierService = ReturnType<typeof createIdentifierService>;
