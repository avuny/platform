import { z } from "@avuny/zod";

// Email-only identifier UI (D-AUTH-06), same bounds as erp/web.
// Named stub bounds: when @avuny/auth/contracts merges (#26), this
// schema derives from the contract so bounds cannot drift.
// Messages are i18n keys; contracts carry keys only.
export const passwordMinLength = 8;

export const signInSchema = z.object({
  email: z
    .string()
    .min(1, "auth.emailRequired")
    .email("auth.emailInvalid"),
  password: z
    .string()
    .min(1, "auth.passwordRequired")
    .min(passwordMinLength, "auth.passwordTooShort"),
});

export type SignInValues = z.infer<typeof signInSchema>;

// Interpolation values for error keys whose copy carries a
// placeholder; without these the placeholder renders literally.
export const errorMessageValues = (
  errorKey: string,
): { min: number } | undefined =>
  errorKey === "auth.passwordTooShort"
    ? { min: passwordMinLength }
    : undefined;
