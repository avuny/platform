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

export interface ChangeUsernameInput {
  accessToken: string;
  /** One raw value; the rules module classifies it, as the add path does. */
  username: string;
  /** The proof the caller earned from a REAUTHENTICATE challenge. */
  reauthProof: string | null | undefined;
  ip: string | null;
  userAgent: string | null;
  requestId?: string | null;
}

export interface SetPrimaryIdentifierInput {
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

  // S3 usernames (issue #12). Mechanics only: the policy is unruled, so the
  // conservative behaviour is implemented and the ruling moves it in one place.
  //
  // What is certain and implemented here: a username is an identifier like the
  // others, so changing it is a sensitive action - it takes a fresh
  // REAUTHENTICATE proof bound to this identity and this session - and the new
  // value is stored unverified, because a value nobody verified is not a
  // sign-in method. What is NOT certain, and is up for the ruling: whether a
  // username change should require a verification step of its own, and whether
  // a username may be a primary identifier at all. Today it may not be changed
  // while it is primary, because the schema requires a primary to be verified
  // and this write clears that flag.
  //
  // The duplicate answer is the add path's decoy, for the same reason: a
  // distinct status for "taken" is an enumeration oracle on a surface any
  // signed-in caller can reach with a proof of their own.
  async function changeUsername(
    input: ChangeUsernameInput,
  ): Promise<AuthResult<{ username: string }>> {
    const caller = await auth.requireAuth(input.accessToken);
    if (!caller.ok) return caller;

    // Validated before the proof is spent, so a refusal changes nothing. An
    // email or a phone here is not a username and answers the validation error
    // rather than being coerced into one.
    const classified = classifyIdentifier(input.username);
    if (!classified || classified.type !== "username") return fail(AuthErrorCode.VALIDATION_ERROR);

    const at = now();
    const proof = verifyReauthProof(input.reauthProof, caller.data, at);
    if (!proof) return fail(AuthErrorCode.VERIFICATION_TOKEN_INVALID);

    const outcome = await store.changeUsernameGuarded({
      identityId: caller.data.identityId,
      sessionId: caller.data.sessionId,
      expectedSecurityVersion: caller.data.securityVersion,
      valueNormalised: classified.valueNormalised,
      proof: {
        challengeId: proof.jti,
        purpose: "REAUTHENTICATE",
        identifierHmac: proof.identifier,
      },
      now: at,
      event: {
        eventType: AuthAuditEvent.USERNAME_CHANGED,
        outcome: "success",
        subjectIdentityId: caller.data.identityId,
        ipAddress: input.ip,
        userAgent: input.userAgent,
        requestId: input.requestId ?? null,
        keyVersion: keys.keyVersion,
      },
      duplicateEvent: {
        eventType: AuthAuditEvent.USERNAME_CHANGED,
        outcome: "failure",
        subjectIdentityId: caller.data.identityId,
        ipAddress: input.ip,
        userAgent: input.userAgent,
        requestId: input.requestId ?? null,
        keyVersion: keys.keyVersion,
        metadata: { reason: "duplicate_username" },
      },
    });
    if (outcome.outcome === "session_dead") return fail(AuthErrorCode.UNAUTHENTICATED);
    // No username to change, and a primary one that cannot be demoted, answer
    // the same validation error an unknown identifier gets.
    if (
      outcome.outcome === "missing" || outcome.outcome === "primary"
    ) {
      return fail(AuthErrorCode.VALIDATION_ERROR);
    }
    if (outcome.outcome === "proof_invalid") return fail(AuthErrorCode.VERIFICATION_TOKEN_INVALID);
    // "changed", "unchanged" and "duplicate" all answer the same way: the
    // caller learns that their request was accepted, not what somebody else
    // holds.
    return ok({ username: classified.valueNormalised });
  }

  // S3 set-primary (issue #12). The owner decision that is still open is the
  // promote rule for *removing* a primary identifier: today a primary cannot be
  // removed at all (removeIdentifierGuarded answers "last"), so there is no
  // moment at which another identifier would be promoted implicitly. This
  // method is the explicit version of the same move, and the store notes that a
  // future promote rule calls it rather than reimplementing the swap - so the
  // rule can change without this slice being rewritten.
  //
  // Conservative where the rule is unset: only an already-verified identifier
  // can be promoted, because a primary has to be a verified one (the schema's
  // `not is_primary or verified_at is not null`) and because promoting an
  // unverified identifier would make a value that cannot sign in the account's
  // headline identifier. An unverified target answers the same validation error
  // an unknown id does, so the caller learns nothing about other rows.
  async function setPrimaryIdentifier(
    input: SetPrimaryIdentifierInput,
  ): Promise<AuthResult<{ primary: true }>> {
    const caller = await auth.requireAuth(input.accessToken);
    if (!caller.ok) return caller;

    // Same shape check as the removal, for the same reason: a non-UUID cannot
    // be a row, and letting it reach Postgres surfaces 22P02 as a 500.
    if (!UUID_SHAPE.test(input.identifierId)) return fail(AuthErrorCode.VALIDATION_ERROR);

    const at = now();
    const proof = verifyReauthProof(input.reauthProof, caller.data, at);
    if (!proof) return fail(AuthErrorCode.VERIFICATION_TOKEN_INVALID);

    const outcome = await store.setPrimaryIdentifierGuarded({
      identityId: caller.data.identityId,
      sessionId: caller.data.sessionId,
      // The version requireAuth authorised against, not a fresh read: a version
      // bumped after authorisation must reject this request, not be adopted by
      // it (the #403 gate's finding 1, applied here).
      expectedSecurityVersion: caller.data.securityVersion,
      identifierId: input.identifierId,
      proof: {
        challengeId: proof.jti,
        purpose: "REAUTHENTICATE",
        identifierHmac: proof.identifier,
      },
      now: at,
      event: {
        eventType: AuthAuditEvent.IDENTIFIER_PRIMARY_SET,
        outcome: "success",
        subjectIdentityId: caller.data.identityId,
        ipAddress: input.ip,
        userAgent: input.userAgent,
        requestId: input.requestId ?? null,
        keyVersion: keys.keyVersion,
      },
    });
    if (outcome.outcome === "session_dead") return fail(AuthErrorCode.UNAUTHENTICATED);
    // Unknown, somebody else's, and unverified all answer the validation error:
    // one answer for every reason the target is not promotable, so the response
    // is not an oracle for which identifiers an identity holds.
    if (outcome.outcome === "missing" || outcome.outcome === "unverified") {
      return fail(AuthErrorCode.VALIDATION_ERROR);
    }
    if (outcome.outcome === "proof_invalid") return fail(AuthErrorCode.VERIFICATION_TOKEN_INVALID);
    // "promoted" and "unchanged" are the same answer: the requested state
    // holds. An idempotent call does not need a distinct status, and a caller
    // retrying after a timeout should not have to interpret one.
    return ok({ primary: true });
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

    // The version the caller was authorised against, taken from the requireAuth
    // snapshot and not re-read here. Re-reading adopted a version bumped after
    // authorisation, so a password change landing in that gap passed the
    // transaction check instead of rejecting the add (gate finding 1 on #403).
    const outcome = await store.addIdentifierGuarded({
      identityId: caller.data.identityId,
      sessionId: caller.data.sessionId,
      expectedSecurityVersion: caller.data.securityVersion,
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

  return { removeIdentifier, addIdentifier, setPrimaryIdentifier, changeUsername };
}
export type IdentifierService = ReturnType<typeof createIdentifierService>;
