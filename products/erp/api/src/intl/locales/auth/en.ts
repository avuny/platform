import type { AuthErrorCode } from "@avuny/auth/contracts";

// Auth namespace catalogue (books pattern:
// apps/server/src/api/intl/locales/auth/en.json). Wording follows
// books where the code exists there. Parity with ar.ts is enforced
// by the Record type: a missing code fails the build.
export const authErrorsEn: Record<AuthErrorCode, string> = {
  INVALID_CREDENTIALS: "The identifier or password is incorrect.",
  ACCOUNT_SUSPENDED: "This account has been suspended.",
  TOO_MANY_ATTEMPTS: "Too many failed attempts. Please try again later.",
  SESSION_NOT_FOUND: "Session not found.",
  REFRESH_TOKEN_INVALID: "Your session has expired. Please sign in again.",
  REFRESH_TOKEN_REUSED: "A security issue was detected. Please sign in again.",
  UNAUTHENTICATED: "Authentication required.",
  WEAK_PASSWORD: "The password does not meet the minimum requirements.",
  INVALID_CURRENT_PASSWORD: "The current password is incorrect.",
  VALIDATION_ERROR: "The request is invalid.",
  OTP_INVALID: "That code is not correct.",
  OTP_EXPIRED: "That code has expired. Request a new one.",
  OTP_ATTEMPTS_EXCEEDED: "Too many incorrect codes. Request a new one.",
  OTP_RESEND_TOO_SOON: "Please wait before requesting another code.",
  OTP_RATE_LIMITED: "Too many codes requested. Please try again later.",
  OTP_DELIVERY_FAILED: "We could not send the code. Please try again.",
  VERIFICATION_TOKEN_INVALID: "That verification has expired. Request a new code.",
  // True for both refusals the code covers: the only sign-in method, and the
  // primary one while no promote rule exists. The old wording ("your only
  // sign-in method") was false for a person with two identifiers who tried to
  // remove the primary.
  // Both refusals are true statements now: keep one method, and a primary one
  // cannot be removed at all until a promote rule exists - adding a second
  // identifier does not unlock it (CodeRabbit at f283656).
  LAST_IDENTIFIER:
    "You cannot remove this sign-in method. Keep at least one, and your primary one cannot be removed yet.",
};
