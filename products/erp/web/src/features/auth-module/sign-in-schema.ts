import { z } from "@avuny/zod";

// Email-only identifier UI (D-AUTH-06); infrastructure accepts more,
// the shell does not offer it. Named stub bounds: when
// @avuny/auth/contracts merges (#26), this schema derives from the
// contract (.extend/factory) so bounds cannot drift
// (frontend-standards §3.5). Messages are i18n keys, translated by
// the form; contracts carry keys only.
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
