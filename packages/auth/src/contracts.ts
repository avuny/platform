import { z } from "@avuny/zod";
import {
  AuthErrorCode,
  authErrorHttpStatus,
  authErrorMessageKey,
} from "./errors.js";

export { AuthErrorCode, authErrorHttpStatus, authErrorMessageKey };

// Client-safe contracts. Identifier is a plain string: infrastructure
// accepts email/phone/username (D-AUTH-06); the current UI restricts
// to email, the API does not.
// Books SignInBodySchema shape: identifier + password only.
// Platform comes from the x-client-platform header (books
// getClientPlatform), never from the body a client can spoof.
export const signInRequestSchema = z.object({
  identifier: z.string().min(1),
  password: z.string().min(1),
});
export type SignInRequest = z.infer<typeof signInRequestSchema>;

// Books RefreshBodySchema: body optional (web sends cookie only).
export const refreshRequestSchema = z
  .object({
    refreshToken: z.string().min(1).optional(),
  })
  .optional()
  .default({});

export const sessionTokensSchema = z.object({
  identityId: z.string(),
  sessionId: z.string(),
  accessToken: z.string(),
  accessTokenExpiresAt: z.string(),
  refreshToken: z.string().optional(),
});

// Wire error: stable code + stable i18n message key; `msg` is filled
// by the product api intl layer in the request locale. Contracts
// never own translations (Khaled 2026-12-22): @avuny/i18n owns
// locale resolution, product intl catalogues own en/ar messages.
export const authErrorSchema = z.object({
  error: z.enum(Object.values(AuthErrorCode) as [string, ...string[]]),
  messageKey: z.string(),
  msg: z.string(),
});

// Books apiValidationErrorSchema shape (packages/contracts/src/
// errors): the OpenAPI validation hook answers 422 with this.
export const apiValidationErrorSchema = z.object({
  success: z.literal(false),
  type: z.literal("validation"),
  code: z.literal("VALIDATION_ERROR"),
  message: z.string(),
  errors: z.array(
    z.object({
      path: z.array(z.union([z.string(), z.number()])),
      code: z.string(),
      message: z.string(),
    }),
  ),
});

// S2 surface (plan 4.4). These describe the API a client sees and hold
// under any ruling on the four open S2 divergences: nothing here decides
// where the destination is stored, how send limits are counted, or when
// delivery happens.
export const sendOtpRequestSchema = z.object({
  identifier: z.string().min(1),
});
export type SendOtpRequest = z.infer<typeof sendOtpRequestSchema>;

// Books SendOtpResponseSchema: the code never appears in a response.
export const sendOtpResponseSchema = z.object({
  challengeId: z.string().min(1),
  expiresAt: z.string(),
  resendAvailableAt: z.string(),
});
export type SendOtpResponse = z.infer<typeof sendOtpResponseSchema>;

export const verifyOtpRequestSchema = z.object({
  challengeId: z.string().min(1),
  code: z.string().min(1),
});
export type VerifyOtpRequest = z.infer<typeof verifyOtpRequestSchema>;

export const verifyOtpResponseSchema = z.object({
  verificationToken: z.string().min(1),
  expiresAt: z.string(),
});
export type VerifyOtpResponse = z.infer<typeof verifyOtpResponseSchema>;

// Sign-up redeems a proof and submits the identifier the code was sent
// to. The proof carries only the destination's HMAC, never the
// plaintext, so the identifier cannot be recovered from it and the body
// is the only place it can come from. Resubmission is safe because
// sign-up recomputes the binding HMAC from the submitted identifier and
// refuses unless it equals the proof's: a client cannot sign up an
// identifier it did not receive a code for.
export const signUpRequestSchema = z.object({
  verificationToken: z.string().min(1),
  identifier: z.string().min(1),
  password: z.string().min(1),
});
export type SignUpRequest = z.infer<typeof signUpRequestSchema>;
