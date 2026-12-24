import { hashPassword } from "../crypto/password.js";
import { verifyProof, type OtpPurpose } from "../crypto/otp.js";
import { generateRefreshToken, hashRefreshToken, hmacHex } from "../crypto/tokens.js";
import { AuthErrorCode, fail, ok, type AuthResult } from "../errors.js";
import {
  authPolicy,
  classifyIdentifier,
  normalizeIdentifier,
  validatePassword,
} from "../rules.js";
import { AuthAuditEvent, type SessionPlatform } from "../types.js";
import type { SignUpStore } from "./ports.js";

export interface SignUpKeys {
  /** Same key the OTP service hashes destinations with. */
  otpSecret: string;
  keyVersion: number;
  /** Same proof secret and kid the OTP service signs with. */
  proofSecret: string;
  proofKid: string;
}

export interface SignUpInput {
  verificationToken: string;
  /** The destination the user is signing up with, submitted in the body. */
  identifier: string;
  password: string;
  platform: SessionPlatform;
  ip: string | null;
  userAgent: string | null;
  requestId?: string | null;
}

export interface SignUpResult {
  identityId: string;
  sessionId: string;
  /** Issued here so the session and its token are created together. */
  refreshToken: string;
}

/**
 * Sign-up: redeem a SIGN_UP proof and create the account (plan 4.4).
 *
 * The order is the ruling's, not a preference:
 * 1. the proof is verified and must be a SIGN_UP proof bound to the
 *    submitted identifier, compared as an HMAC because the challenge
 *    stores nothing else;
 * 2. the password is validated *before* the proof is consumed, so a weak
 *    password returns 422 and leaves the proof usable (D-AUTH-05);
 * 3. only then is the proof consumed, in the same transaction that
 *    creates the account, so a duplicate or a crash cannot spend it.
 */
export function createSignUpService(deps: {
  store: SignUpStore;
  keys: SignUpKeys;
  now?: () => Date;
}) {
  const now = deps.now ?? (() => new Date());
  const { store, keys } = deps;
  const identifierHmac = (value: string) => hmacHex(keys.otpSecret, normalizeIdentifier(value));

  async function signUp(input: SignUpInput): Promise<AuthResult<SignUpResult>> {
    const at = now();
    const proof = verifyProof(keys.proofSecret, input.verificationToken, at);
    // An invalid, expired, mistyped or wrongly bound proof is one answer.
    if (!proof) return fail(AuthErrorCode.VERIFICATION_TOKEN_INVALID);
    if (proof.purpose !== ("SIGN_UP" satisfies OtpPurpose)) {
      return fail(AuthErrorCode.VERIFICATION_TOKEN_INVALID);
    }
    // The proof carries the destination's HMAC, not the plaintext: the
    // submitted identifier is classified here, and its HMAC must equal
    // the proof's claim, or the proof belongs to a different destination.
    const classified = classifyIdentifier(input.identifier);
    if (!classified) return fail(AuthErrorCode.VERIFICATION_TOKEN_INVALID);
    if (identifierHmac(input.identifier) !== proof.identifier) {
      return fail(AuthErrorCode.VERIFICATION_TOKEN_INVALID);
    }

    // D-AUTH-05: validate before any proof is consumed.
    const passwordOk = validatePassword(input.password);
    if (!passwordOk.ok) return passwordOk;

    const consumed = await store.consumeSignUpProof(proof.jti, at);
    if (!consumed) return fail(AuthErrorCode.VERIFICATION_TOKEN_INVALID);

    const refreshToken = generateRefreshToken();
    const created = await store.createAccount({
      identifierType: classified.type,
      identifierNormalised: classified.valueNormalised,
      passwordHash: await hashPassword(input.password),
      platform: input.platform,
      idleExpiresAt: new Date(at.getTime() + authPolicy.sessionIdleTtlSeconds * 1000),
      absoluteExpiresAt: new Date(at.getTime() + authPolicy.sessionAbsoluteTtlSeconds * 1000),
      ip: input.ip,
      userAgent: input.userAgent,
      refreshTokenHash: hashRefreshToken(refreshToken),
      now: at,
    });
    if (created.kind === "duplicate") {
      // The proof was spent on a race that lost. That is deliberate: the
      // alternative is a proof that stays usable after a duplicate
      // attempt, which is a guessing surface for an identifier that
      // already exists.
      return fail(AuthErrorCode.INVALID_CREDENTIALS);
    }

    await store.writeAudit({
      eventType: AuthAuditEvent.SIGN_UP, outcome: "success",
      subjectIdentityId: created.identity.id, sessionId: created.session.id,
      identifierHmac: identifierHmac(input.identifier),
      keyVersion: keys.keyVersion, ipAddress: input.ip,
      userAgent: input.userAgent, requestId: input.requestId ?? null,
      metadata: { identifierType: classified.type, platform: input.platform },
    });

    return ok({
      identityId: created.identity.id,
      sessionId: created.session.id,
      refreshToken,
    });
  }

  return { signUp };
}

export type SignUpService = ReturnType<typeof createSignUpService>;
