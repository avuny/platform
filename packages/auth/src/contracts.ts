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
