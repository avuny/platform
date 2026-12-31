import { verifyProof } from "../crypto/otp.js";
import { AuthErrorCode, fail, ok, type AuthResult } from "../errors.js";
import type { AuthStore } from "../ports.js";
import { classifyIdentifier } from "../rules.js";
import { AuthAuditEvent } from "../types.js";
import type { AuthService } from "../service.js";
import { uuidv7 } from "../ids.js";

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

export interface AddIdentifierInput {
  accessToken: string;
  /** One raw value; the rules module classifies it, as sign-in and reset do. */
  identifier: string;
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

  /**
   * One answer for absent, expired, mistyped, wrong-purpose and wrong-identity
   * proofs: the caller either holds a fresh proof for this identity in this
   * session or the action does not happen. Removing a sign-in method and
   * adding one ask the same question, so they ask it here once.
   */
  function verifyReauthProof(
    reauthProof: string | null | undefined,
    caller: { identityId: string; sessionId: string },
    at: Date,
  ) {
    const proof = reauthProof
      ? verifyProof(keys.proofSecret, reauthProof, at)
      : null;
    if (
      !proof || proof.purpose !== "REAUTHENTICATE" ||
      proof.sub !== caller.identityId || proof.sid !== caller.sessionId
    ) {
      return null;
    }
    return proof;
  }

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
    const proof = verifyReauthProof(input.reauthProof, caller.data, at);
    if (!proof) return fail(AuthErrorCode.VERIFICATION_TOKEN_INVALID);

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

  // S3 criterion "sensitive actions refused without fresh re-auth", applied
  // to the other direction (issue #12): adding a sign-in method is as
  // sensitive as removing one - it is how a caller who already holds a session
  // keeps it - so it takes the same REAUTHENTICATE proof, bound to this
  // identity and to this session.
  //
  // Owner-approved rules, not defaults: the owner decisions register, #420
  // comment 8253385924 section 3B, with the divergence recorded as D-AUTH-11.
  // (1) a fresh re-auth proof is required; (2) the identifier is
  // stored unverified and can neither sign in nor reset until it is verified;
  // (3) a value somebody already holds answers exactly what a success answers
  // and nothing is added - a distinct status there would be an enumeration
  // oracle (422 means taken, 201 means free) on a surface where any signed-in
  // caller can mint a re-auth proof. The proof is spent on both paths for the
  // same reason, and the duplicate is recorded only in the audit row for the
  // operator. Each default is the reversible direction and a ruling can replace
  // it.
  async function addIdentifier(
    input: AddIdentifierInput,
  ): Promise<AuthResult<{ id: string; type: string; verified: false }>> {
    const caller = await auth.requireAuth(input.accessToken);
    if (!caller.ok) return caller;

    // Refused before the proof is spent: the add path must not accept a value
    // sign-in would refuse, and a refusal changes nothing.
    const classified = classifyIdentifier(input.identifier);
    if (!classified) return fail(AuthErrorCode.VALIDATION_ERROR);

    // Usernames are exempt from verification - a username cannot receive an OTP,
    // which is why the sign-in refusal is type-aware - so adding one through this
    // route would create a sign-in method that skips the rule the route exists to
    // enforce. Refused here rather than half-enforced; a later username slice
    // decides its own policy.
    if (classified.type === "username") return fail(AuthErrorCode.VALIDATION_ERROR);

    const at = now();
    const proof = verifyReauthProof(input.reauthProof, caller.data, at);
    if (!proof) return fail(AuthErrorCode.VERIFICATION_TOKEN_INVALID);

    // The version the caller was authorised against. The store re-checks it
    // inside its transaction, so a suspension or a password change landing
    // between this read and the write makes the request write nothing.
    const identity = await store.getIdentity(caller.data.identityId);
    if (!identity) return fail(AuthErrorCode.UNAUTHENTICATED);

    const outcome = await store.addIdentifierGuarded({
      identityId: caller.data.identityId,
      sessionId: caller.data.sessionId,
      expectedSecurityVersion: identity.securityVersion,
      type: classified.type,
      valueNormalised: classified.valueNormalised,
      proof: {
        challengeId: proof.jti,
        purpose: "REAUTHENTICATE",
        identifierHmac: proof.identifier,
      },
      now: at,
      event: {
        eventType: AuthAuditEvent.IDENTIFIER_ADDED,
        outcome: "success",
        subjectIdentityId: caller.data.identityId,
        ipAddress: input.ip,
        userAgent: input.userAgent,
        requestId: input.requestId ?? null,
        keyVersion: keys.keyVersion,
      },
      // The duplicate is recorded for the operator and nowhere else: same event
      // type, outcome failure, reason in metadata, so a log reader can tell the
      // two apart while the caller cannot.
      duplicateEvent: {
        eventType: AuthAuditEvent.IDENTIFIER_ADDED,
        outcome: "failure",
        subjectIdentityId: caller.data.identityId,
        ipAddress: input.ip,
        userAgent: input.userAgent,
        requestId: input.requestId ?? null,
        keyVersion: keys.keyVersion,
        metadata: { reason: "duplicate_identifier" },
      },
    });
    // The session or the identity moved under this request. Nothing was written,
    // and the answer is the one an unauthenticated caller gets.
    if (outcome.outcome === "session_dead") return fail(AuthErrorCode.UNAUTHENTICATED);
    // Plan 4.5's ceiling of four identifiers: about the caller's own identity,
    // so a distinct refusal here tells them nothing about anybody else's.
    if (outcome.outcome === "limit") return fail(AuthErrorCode.VALIDATION_ERROR);
    if (outcome.outcome === "duplicate") {
      // The decoy: the same shape a success answers, naming a row that does not
      // exist - including the id's version and format, because a v4 decoy next
      // to a v7 row tells "taken" from "free" by looking at one nibble (gate
      // finding 1 on PR #403). A later verify or remove on it behaves like a row that is gone,
      // which is indistinguishable from an expired challenge. Nothing is added,
      // nothing is sent to the other account. The proof was spent by the store
      // on this path exactly as it is on a success, so replaying it adds nothing
      // - an unspent proof here would itself say "taken".
      return ok({
        id: uuidv7(),
        type: classified.type,
        verified: false as const,
      });
    }
    // Already spent: the same answer as a forged proof.
    if (outcome.outcome === "proof_invalid") {
      return fail(AuthErrorCode.VERIFICATION_TOKEN_INVALID);
    }
    return ok({
      id: outcome.identifierId,
      type: classified.type,
      verified: false as const,
    });
  }

  return { removeIdentifier, addIdentifier };
}
export type IdentifierService = ReturnType<typeof createIdentifierService>;
