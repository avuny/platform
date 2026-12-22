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
  SESSION_REVOKED: "Your session has been revoked. Please sign in again.",
  SESSION_EXPIRED: "Your session has expired. Please sign in again.",
  REFRESH_REUSE_DETECTED:
    "A security issue was detected. Please sign in again.",
  WEAK_PASSWORD: "The password does not meet the minimum requirements.",
  VALIDATION_ERROR: "The request is invalid.",
};
