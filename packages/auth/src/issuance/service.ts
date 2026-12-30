import type { AuthService } from "../service.js";
import type { AuthStore } from "../ports.js";
import type { OtpService } from "../otp/service.js";
import type { OtpDelivery } from "../otp/ports.js";
import { AuthErrorCode, fail, ok, type AuthResult } from "../errors.js";
import { classifyIdentifier } from "../rules.js";

// #383: proof issuance for the account endpoints. Before this file, the reset
// and identifier-removal endpoints could not be reached by a mounted client at
// all: the ERP mount issues SIGN_UP proofs only, so nothing minted the
// FORGET_PASSWORD proof a reset redeems or the session-bound REAUTHENTICATE
// proof a removal requires (gate 8214102955, dual 005 6557113210, 033
// 6557160466).
//
// The two functions here are the missing half of that flow, and the rules they
// hold are the ones the services behind them already assume:
//
// 1. The forgot-password send answers exactly as the sign-up send answers. The
//    OTP service never looks an account up, so a registered address and an
//    unregistered one get the same 202, the same shape and the same timing
//    class. This file does add one lookup - whether the identifier is verified -
//    and its result selects only whether to DELIVER the code or record a decoy
//    audit: it never changes what the caller is told, so a registered address
//    and an unregistered one still answer alike (sendForgotPassword below says
//    the same thing at the call site).
// 2. The re-auth send is authenticated and the identity and session come from
//    the bearer. The body may only CHOOSE among the caller's own verified
//    identifiers, so it can never be pointed at somebody else's address, and
//    an unverified identifier is never sent to.
// 3. Both are rate limited by the OTP service's own per-identifier and per-IP
//    caps; this file adds no second policy that could drift from them.

const FORGET_PASSWORD_PURPOSE = "FORGET_PASSWORD" as const;
const REAUTHENTICATE_PURPOSE = "REAUTHENTICATE" as const;

export interface SendResult {
  challengeId: string;
  expiresAt: string;
  resendAvailableAt: string;
}

export interface SendInput {
  ip: string | null;
  userAgent: string | null;
  requestId?: string | null;
  /**
   * How this send is pushed after the response. A per-request scheduler wins
   * over the composition default because a Worker can only retain the task
   * with the `c.executionCtx.waitUntil` of the request that created it; the
   * default was detached, and an isolate teardown can kill a detached task
   * after the 202 has already gone out (gate 8219804926, finding 1).
   */
  schedule?: (task: () => Promise<void>) => void;
}

export function createIssuanceService(deps: {
  otp: OtpService;
  auth: AuthService;
  store: AuthStore;
  /** Where the code leaves the system. Same port the OTP send route uses. */
  delivery: OtpDelivery;
  /** Push the send after the response; tests pass a collector. */
  schedule?: (task: () => Promise<void>) => void;
}) {
  const { otp, auth, store, delivery } = deps;
  // A detached task's rejection must not take the process down: the delivery
  // attempt is already caught inside the task, so a rejection that reaches here
  // is the audit write failing, and Node's default mode turns that into a
  // terminated process with the code already sent (CodeRabbit at f283656).
  const schedule =
    deps.schedule ??
    ((task: () => Promise<void>) => {
      void task().catch(() => {});
    });

  /**
   * Delivery is the route's job in the OTP family, and it is this service's
   * job here for the same reason: the code must leave through the delivery
   * port, a delivery failure must void the challenge rather than leave a code
   * that never arrived looking sent, and the audit must not be able to undo a
   * code that did arrive. This mirrors send-otp.route.ts exactly, because two
   * different delivery disciplines is how one of them ends up wrong.
   */
  /**
   * The decoy path's one side effect: an audit row that says a challenge was
   * created and deliberately not delivered. The response is untouched - that is
   * the whole point - so the audit trail is where a spray against unknown
   * addresses has to be visible.
   */
  const auditDecoy = (
    issued: { identifier: string },
    input: SendInput,
  ) =>
    (input.schedule ?? schedule)(async () => {
      await otp.recordDecoy({
        purpose: FORGET_PASSWORD_PURPOSE,
        identifier: issued.identifier,
        ip: input.ip,
        userAgent: input.userAgent,
        requestId: input.requestId ?? null,
      });
    });

  const deliver = (
    issued: { challengeId: string; identifier: string; code: string },
    purpose: "FORGET_PASSWORD" | "REAUTHENTICATE",
    input: SendInput,
  ) =>
    (input.schedule ?? schedule)(async () => {
      try {
        await delivery.send({
          to: issued.identifier,
          code: issued.code,
          purpose,
        });
      } catch {
        await otp.failSend({
          challengeId: issued.challengeId,
          purpose,
          identifier: issued.identifier,
          ip: input.ip,
          userAgent: input.userAgent,
          requestId: input.requestId ?? null,
        });
        return;
      }
      await otp.confirmSent({
        challengeId: issued.challengeId,
        purpose,
        identifier: issued.identifier,
        ip: input.ip,
        userAgent: input.userAgent,
        requestId: input.requestId ?? null,
      });
    });

  /**
   * A FORGET_PASSWORD code for the identifier the person typed.
   *
   * #383 scope 1, the policy the relay seat took at 14:00 EET 30 Dec 2026 -
   * main acting for Khaled, not the fleet coordinator, and recorded as a
   * default awaiting Khaled's own product ruling: a code is DELIVERED only to
   * an identifier that belongs to an account and is verified. Every other
   * destination - unknown, unverified, or not even classifiable - gets a decoy
   * challenge: the same 202, the same body shape, the same single lookup, and
   * nothing delivered. The challenge is issued in both cases, so the
   * per-identifier and per-IP caps count both the same way and neither the
   * answer nor the timing can tell the two apart.
   *
   * This is stricter than the plan's "no account lookup" wording on purpose:
   * the lookup decides only whether to DELIVER, never what to answer, so it
   * cannot become an enumeration oracle - and it stops real codes being sent to
   * addresses that have proved nothing (gate 8219804926, finding 2).
   */
  async function sendForgotPassword(
    input: SendInput & { identifier: string },
  ): Promise<AuthResult<SendResult>> {
    const classified = classifyIdentifier(input.identifier);
    // One normalisation, used by BOTH the decision and the delivery. Before
    // this, the lookup used the trimmed, lowercased value while the send went
    // to the raw string the caller typed, so a padded or mixed-case address was
    // found as an account and then delivered to something that is not the
    // address the account was found by (gate at 7157c22, P2). The re-auth send
    // below already issues for the normalised value; this is the same rule.
    const target = classified ? classified.valueNormalised : input.identifier;
    const found = classified
      ? await store.findIdentifier(classified.type, target)
      : undefined;
    // `findIdentifier` answers null for a miss, so the guard covers both the
    // miss and an unverified row without a second branch that could drift.
    const deliverable = Boolean(found && found.identifier.verifiedAt !== null);

    const issued = await otp.issue({
      purpose: FORGET_PASSWORD_PURPOSE,
      identifier: target,
      ip: input.ip,
      userAgent: input.userAgent,
      requestId: input.requestId ?? null,
    });
    if (!issued.ok) return issued;
    // A decoy keeps the challenge (so the caps and the response are identical)
    // and skips only the delivery. Nothing else in this function branches on
    // the lookup, which is what keeps the answer uniform.
    if (deliverable) deliver(issued.data, FORGET_PASSWORD_PURPOSE, input);
    else auditDecoy(issued.data, input);
    return ok({
      challengeId: issued.data.challengeId,
      expiresAt: issued.data.expiresAt,
      resendAvailableAt: issued.data.resendAvailableAt,
    });
  }

  /**
   * A REAUTHENTICATE code for the caller's own verified identifier, bound to
   * the identity and the session the bearer proves. `identifier` only chooses
   * among the caller's verified identifiers; anything else is the same
   * refusal, so this cannot be used to test whether an address exists.
   */
  async function sendReAuth(
    input: SendInput & { accessToken: string; identifier: string },
  ): Promise<AuthResult<SendResult>> {
    const caller = await auth.requireAuth(input.accessToken);
    if (!caller.ok) return caller;

    // The code goes to an identifier that must be the caller's own AND
    // verified. One refusal covers "not yours", "not verified" and "no such
    // identifier", so this cannot be used to test whether an address exists.
    const classified = classifyIdentifier(input.identifier);
    if (!classified) return fail(AuthErrorCode.VALIDATION_ERROR);
    const found = await store.findIdentifier(classified.type, classified.valueNormalised);
    if (
      !found || found.identity.id !== caller.data.identityId ||
      found.identifier.verifiedAt === null
    ) {
      return fail(AuthErrorCode.VALIDATION_ERROR);
    }
    const target = found.identifier.valueNormalised;

    const issued = await otp.issue({
      purpose: REAUTHENTICATE_PURPOSE,
      identifier: target,
      identityId: caller.data.identityId,
      sessionId: caller.data.sessionId,
      ip: input.ip,
      userAgent: input.userAgent,
      requestId: input.requestId ?? null,
    });
    if (!issued.ok) return issued;
    deliver(issued.data, REAUTHENTICATE_PURPOSE, input);
    return ok({
      challengeId: issued.data.challengeId,
      expiresAt: issued.data.expiresAt,
      resendAvailableAt: issued.data.resendAvailableAt,
    });
  }

  return { sendForgotPassword, sendReAuth };
}

export type IssuanceService = ReturnType<typeof createIssuanceService>;
