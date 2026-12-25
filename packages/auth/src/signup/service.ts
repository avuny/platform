import { identifierBinding } from "../binding.js";
import { hashPassword } from "../crypto/password.js";
import { verifyProof, type OtpPurpose } from "../crypto/otp.js";
import {
  generateRefreshToken,
  hashRefreshToken,
  signAccessToken,
} from "../crypto/tokens.js";
import { AuthErrorCode, fail, ok, type AuthResult } from "../errors.js";
import {
  authPolicy,
  classifyIdentifier,
  validatePassword,
} from "../rules.js";
import type { SessionPlatform } from "../types.js";
import type { SignUpStore } from "./ports.js";

export interface SignUpKeys {
  /** Same key the OTP service hashes destinations with. */
  otpSecret: string;
  keyVersion: number;
  /** Same proof secret and kid the OTP service signs with. */
  proofSecret: string;
  proofKid: string;
  /** Same access-token key and kid sign-in mints with. */
  accessTokenKey: string;
  accessTokenKid: string;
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

/**
 * The same shape sign-in returns (`sessionTokensSchema`), because a
 * client that just signed up is signed in. Sign-up mints the access
 * token here rather than handing the route a second token minter.
 */
export interface SignUpResult {
  identityId: string;
  sessionId: string;
  accessToken: string;
  accessTokenExpiresAt: string;
  refreshToken: string;
}

const SIGN_UP_PURPOSE = "SIGN_UP" satisfies OtpPurpose;

/**
 * Sign-up: redeem a SIGN_UP proof and create the account (plan §4.4).
 *
 * The order is the ruling's, not a preference:
 * 1. the proof is verified, must be a SIGN_UP proof, and its identifier
 *    binding must match the submitted identifier. The proof carries the
 *    binding HMAC, not the plaintext, so this comparison is the whole
 *    binding, and it is computed with the same helper the OTP service
 *    uses when it creates the challenge (binding.ts);
 * 2. the password is validated *before* anything is spent, so a weak
 *    password returns 422 and leaves the proof usable (D-AUTH-05);
 * 3. the password is hashed before the redeem call, so a throw inside
 *    the hash cannot burn the proof either;
 * 4. the redeem is one store transaction: consume, create and audit
 *    commit together (plan §4.1).
 */
export function createSignUpService(deps: {
  store: SignUpStore;
  keys: SignUpKeys;
  now?: () => Date;
}) {
  const now = deps.now ?? (() => new Date());
  const { store, keys } = deps;
  const bindingOf = (value: string) =>
    identifierBinding(keys.otpSecret, SIGN_UP_PURPOSE, value);

  async function signUp(input: SignUpInput): Promise<AuthResult<SignUpResult>> {
    const at = now();
    const proof = verifyProof(keys.proofSecret, input.verificationToken, at);
    // An invalid, expired, mistyped or wrongly bound proof is one answer.
    if (!proof) return fail(AuthErrorCode.VERIFICATION_TOKEN_INVALID);
    if (proof.purpose !== SIGN_UP_PURPOSE) {
      return fail(AuthErrorCode.VERIFICATION_TOKEN_INVALID);
    }
    const classified = classifyIdentifier(input.identifier);
    if (!classified) return fail(AuthErrorCode.VERIFICATION_TOKEN_INVALID);
    const identifierHmac = bindingOf(input.identifier);
    if (identifierHmac !== proof.identifier) {
      return fail(AuthErrorCode.VERIFICATION_TOKEN_INVALID);
    }

    // D-AUTH-05: validate before any proof is consumed.
    const passwordOk = validatePassword(input.password);
    if (!passwordOk.ok) return passwordOk;

    const passwordHash = await hashPassword(input.password);
    const refreshToken = generateRefreshToken();

    const outcome = await store.redeemSignUp({
      proof: {
        challengeId: proof.jti,
        purpose: SIGN_UP_PURPOSE,
        identifierHmac,
      },
      account: {
        identifierType: classified.type,
        identifierNormalised: classified.valueNormalised,
        passwordHash,
        platform: input.platform,
        idleExpiresAt: new Date(at.getTime() + authPolicy.sessionIdleTtlSeconds * 1000),
        absoluteExpiresAt: new Date(at.getTime() + authPolicy.sessionAbsoluteTtlSeconds * 1000),
        refreshTokenHash: hashRefreshToken(refreshToken),
        ip: input.ip,
        userAgent: input.userAgent,
      },
      audit: {
        keyVersion: keys.keyVersion,
        requestId: input.requestId ?? null,
        metadata: { identifierType: classified.type, platform: input.platform },
      },
      now: at,
    });

    if (outcome.kind === "proof_invalid") {
      return fail(AuthErrorCode.VERIFICATION_TOKEN_INVALID);
    }
    if (outcome.kind === "duplicate") {
      // Ruled behaviour: the proof is spent on the duplicate. See the
      // port comment; the store commits the consume and records the
      // failure row.
      return fail(AuthErrorCode.INVALID_CREDENTIALS);
    }
    const { accessToken, accessTokenExpiresAt } = signAccessToken(
      keys.accessTokenKey,
      keys.accessTokenKid,
      { sub: outcome.identity.id, sid: outcome.session.id },
      authPolicy.accessTokenTtlSeconds,
    );
    return ok({
      identityId: outcome.identity.id,
      sessionId: outcome.session.id,
      accessToken,
      accessTokenExpiresAt,
      refreshToken,
    });
  }

  return { signUp };
}

export type SignUpService = ReturnType<typeof createSignUpService>;
