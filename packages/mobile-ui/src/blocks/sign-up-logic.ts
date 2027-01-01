/**
 * Pure sign-up step logic for the mobile sign-up block (issue #83),
 * kept React Native-free so it is testable in node vitest
 * (sign-in-logic pattern). Steps mirror the erp/web sign-up flow
 * (`products/erp/web/src/features/auth-module/sign-up-form.tsx`):
 * email -> code -> password. The host owns step transitions,
 * validation schemas and submission; this only gates the submit
 * button per step, like `canSubmitSignIn`.
 */
export type SignUpStep = "email" | "code" | "password";

export type SignUpValues = {
  email: string;
  code: string;
  password: string;
};

/**
 * Submit is enabled only when the current step's field is filled
 * and not pending. Code completeness is against the host-supplied
 * `codeLength` (contracts `OTP_CODE_LENGTH`); this package does not
 * import auth contracts (otp.tsx pattern). Password length policy
 * stays with the host schema / server (D-AUTH-05), as on web.
 */
export function canSubmitSignUp(
  step: SignUpStep,
  values: SignUpValues,
  codeLength: number,
  isPending: boolean,
): boolean {
  if (isPending) return false;
  switch (step) {
    case "email":
      return values.email.trim().length > 0;
    case "code":
      return values.code.length === codeLength;
    case "password":
      return values.password.length > 0;
  }
}
