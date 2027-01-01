import { z } from "@avuny/zod";
import { passwordMinLength } from "./sign-in-schema";

// Sign-up with OTP (issue #83 AC2), email-only identifier UI
// (D-AUTH-06), mirroring erp/web sign-up-schema.ts step for step:
// email -> code -> password. One schema per step so each screen
// validates only what it asks; messages are i18n keys, translated
// by the screen (contracts carry keys only). Code length matches
// @avuny/auth OTP generation (6 digits); the server remains the
// authority — a wrong or expired code answers with its messageKey,
// mapped to a host key in auth-api.ts.
export const otpCodeLength = 6;

export const signUpEmailSchema = z.object({
  email: z
    .string()
    .min(1, "auth.emailRequired")
    .email("auth.emailInvalid"),
});
export type SignUpEmailValues = z.infer<typeof signUpEmailSchema>;

export const signUpCodeSchema = z.object({
  code: z
    .string()
    .min(1, "auth.codeRequired")
    .regex(/^[0-9]{6}$/, "auth.codeInvalid"),
});
export type SignUpCodeValues = z.infer<typeof signUpCodeSchema>;

export const signUpPasswordSchema = z.object({
  password: z
    .string()
    .min(1, "auth.passwordRequired")
    .min(passwordMinLength, "auth.passwordTooShort"),
});
export type SignUpPasswordValues = z.infer<typeof signUpPasswordSchema>;
