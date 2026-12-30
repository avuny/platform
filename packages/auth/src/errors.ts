// Error codes adopted from books verbatim (packages/contracts/src/
// user/errors.ts + auth errors-http-map; immutable once shipped).
// UNAUTHENTICATED is books requireAuth's code; VALIDATION_ERROR is
// books' global validation code. Invented SESSION_REVOKED /
// SESSION_EXPIRED / REFRESH_REUSE_DETECTED codes from the first S1
// draft were removed 2026-12-22 (D-0005): refresh failures are
// REFRESH_TOKEN_INVALID / REFRESH_TOKEN_REUSED like books.
export const AuthErrorCode = {
  INVALID_CREDENTIALS: "INVALID_CREDENTIALS",
  ACCOUNT_SUSPENDED: "ACCOUNT_SUSPENDED",
  TOO_MANY_ATTEMPTS: "TOO_MANY_ATTEMPTS",
  REFRESH_TOKEN_INVALID: "REFRESH_TOKEN_INVALID",
  REFRESH_TOKEN_REUSED: "REFRESH_TOKEN_REUSED",
  SESSION_NOT_FOUND: "SESSION_NOT_FOUND",
  // S3 (books packages/contracts/src/user/errors.ts + auth
  // errors-http-map.ts): the change-password route answers 403 when the
  // current password is wrong. Books verbatim, immutable once shipped.
  INVALID_CURRENT_PASSWORD: "INVALID_CURRENT_PASSWORD",
  // D-AUTH-05 (Khaled 2026-12-22): 422 on every route that sets a
  // password, validated before any proof is consumed.
  WEAK_PASSWORD: "WEAK_PASSWORD",
  // S2 (plan 4.4). Codes and statuses from books
  // otp/core/errors/errors-http-map.ts (D-0005), immutable once shipped.
  OTP_INVALID: "OTP_INVALID",
  OTP_EXPIRED: "OTP_EXPIRED",
  OTP_ATTEMPTS_EXCEEDED: "OTP_ATTEMPTS_EXCEEDED",
  OTP_RESEND_TOO_SOON: "OTP_RESEND_TOO_SOON",
  OTP_RATE_LIMITED: "OTP_RATE_LIMITED",
  OTP_DELIVERY_FAILED: "OTP_DELIVERY_FAILED",
  VERIFICATION_TOKEN_INVALID: "VERIFICATION_TOKEN_INVALID",
  // S3 identifier removal (issue #12): removing the last verified sign-in
  // method would lock the owner out. New in platform; books has no
  // identifier-removal route, so there is no key to carry over.
  LAST_IDENTIFIER: "LAST_IDENTIFIER",
  UNAUTHENTICATED: "UNAUTHENTICATED",
  VALIDATION_ERROR: "VALIDATION_ERROR",
} as const;
export type AuthErrorCode = (typeof AuthErrorCode)[keyof typeof AuthErrorCode];

// Books authErrorsHttpMap statuses (SESSION_NOT_FOUND is 404 there).
export const authErrorHttpStatus: Record<AuthErrorCode, number> = {
  INVALID_CREDENTIALS: 401,
  ACCOUNT_SUSPENDED: 403,
  TOO_MANY_ATTEMPTS: 429,
  REFRESH_TOKEN_INVALID: 401,
  REFRESH_TOKEN_REUSED: 401,
  SESSION_NOT_FOUND: 404,
  INVALID_CURRENT_PASSWORD: 403,
  WEAK_PASSWORD: 422,
  OTP_INVALID: 400,
  OTP_EXPIRED: 400,
  OTP_ATTEMPTS_EXCEEDED: 429,
  OTP_RESEND_TOO_SOON: 429,
  OTP_RATE_LIMITED: 429,
  // Books maps a provider failure to 502; the only server-error status
  // in this map, and deliberate: the caller's request was well formed.
  OTP_DELIVERY_FAILED: 502,
  VERIFICATION_TOKEN_INVALID: 400,
  LAST_IDENTIFIER: 422,
  UNAUTHENTICATED: 401,
  VALIDATION_ERROR: 422,
};

// Stable i18n message keys only (Khaled 2026-12-22): contracts and
// core never own translations. @avuny/i18n owns locale resolution;
// the product api intl layer owns en/ar catalogues per namespace
// (books pattern: apps/server/src/api/intl/locales/<ns>/{en,ar}.json)
// and translates messageKey -> msg per request.
export const authErrorMessageKey: Record<AuthErrorCode, string> = {
  INVALID_CREDENTIALS: "auth:errors.INVALID_CREDENTIALS",
  ACCOUNT_SUSPENDED: "auth:errors.ACCOUNT_SUSPENDED",
  TOO_MANY_ATTEMPTS: "auth:errors.TOO_MANY_ATTEMPTS",
  REFRESH_TOKEN_INVALID: "auth:errors.REFRESH_TOKEN_INVALID",
  REFRESH_TOKEN_REUSED: "auth:errors.REFRESH_TOKEN_REUSED",
  SESSION_NOT_FOUND: "auth:errors.SESSION_NOT_FOUND",
  INVALID_CURRENT_PASSWORD: "auth:errors.INVALID_CURRENT_PASSWORD",
  WEAK_PASSWORD: "auth:errors.WEAK_PASSWORD",
  OTP_INVALID: "auth:errors.OTP_INVALID",
  OTP_EXPIRED: "auth:errors.OTP_EXPIRED",
  OTP_ATTEMPTS_EXCEEDED: "auth:errors.OTP_ATTEMPTS_EXCEEDED",
  OTP_RESEND_TOO_SOON: "auth:errors.OTP_RESEND_TOO_SOON",
  OTP_RATE_LIMITED: "auth:errors.OTP_RATE_LIMITED",
  OTP_DELIVERY_FAILED: "auth:errors.OTP_DELIVERY_FAILED",
  VERIFICATION_TOKEN_INVALID: "auth:errors.VERIFICATION_TOKEN_INVALID",
  LAST_IDENTIFIER: "auth:errors.LAST_IDENTIFIER",
  UNAUTHENTICATED: "auth:errors.UNAUTHENTICATED",
  VALIDATION_ERROR: "auth:errors.VALIDATION_ERROR",
};

export type AuthResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: AuthErrorCode; messageKey: string };

export const ok = <T>(data: T): AuthResult<T> => ({ ok: true, data });
export const fail = (error: AuthErrorCode): AuthResult<never> => ({
  ok: false,
  error,
  messageKey: authErrorMessageKey[error],
});
