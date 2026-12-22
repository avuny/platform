import { z } from "@avuny/zod";
import { AuthErrorCode, authErrorHttpStatus } from "./errors.js";

export { AuthErrorCode, authErrorHttpStatus };

// Client-safe contracts. Identifier is a plain string: infrastructure
// accepts email/phone/username (D-AUTH-06); the current UI restricts
// to email, the API does not.
export const signInRequestSchema = z.object({
  identifier: z.string().min(1),
  password: z.string().min(1),
  platform: z.enum(["web", "mobile", "api"]).default("web"),
});
export type SignInRequest = z.infer<typeof signInRequestSchema>;

export const refreshRequestSchema = z.object({
  refreshToken: z.string().min(1).optional(),
});

export const sessionTokensSchema = z.object({
  identityId: z.string(),
  sessionId: z.string(),
  accessToken: z.string(),
  accessTokenExpiresAt: z.string(),
  refreshToken: z.string().optional(),
});

export const authErrorSchema = z.object({
  error: z.enum(Object.values(AuthErrorCode) as [string, ...string[]]),
  msg: z.string(),
});

// en/ar message keys for auth errors (full i18n wiring lands with
// @avuny/i18n; keys are stable from S1).
export const authErrorMessages = {
  en: {
    INVALID_CREDENTIALS: "Invalid credentials",
    ACCOUNT_SUSPENDED: "Account is suspended",
    TOO_MANY_ATTEMPTS: "Too many failed attempts. Please try again later.",
    WEAK_PASSWORD: "Password is too weak",
  },
  ar: {
    INVALID_CREDENTIALS: "بيانات الدخول غير صحيحة",
    ACCOUNT_SUSPENDED: "الحساب موقوف",
    TOO_MANY_ATTEMPTS: "محاولات كثيرة. حاول مرة أخرى لاحقًا.",
    WEAK_PASSWORD: "كلمة المرور ضعيفة",
  },
} as const;
