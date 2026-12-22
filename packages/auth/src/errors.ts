// Error codes adopted from books verbatim (immutable once shipped).
export const AuthErrorCode = {
  INVALID_CREDENTIALS: "INVALID_CREDENTIALS",
  ACCOUNT_SUSPENDED: "ACCOUNT_SUSPENDED",
  TOO_MANY_ATTEMPTS: "TOO_MANY_ATTEMPTS",
  SESSION_NOT_FOUND: "SESSION_NOT_FOUND",
  SESSION_REVOKED: "SESSION_REVOKED",
  SESSION_EXPIRED: "SESSION_EXPIRED",
  REFRESH_REUSE_DETECTED: "REFRESH_REUSE_DETECTED",
  // D-AUTH-05 (Khaled 2026-12-22): 422 on every route that sets a
  // password, validated before any proof is consumed.
  WEAK_PASSWORD: "WEAK_PASSWORD",
  VALIDATION_ERROR: "VALIDATION_ERROR",
} as const;
export type AuthErrorCode = (typeof AuthErrorCode)[keyof typeof AuthErrorCode];

export const authErrorHttpStatus: Record<AuthErrorCode, number> = {
  INVALID_CREDENTIALS: 401,
  ACCOUNT_SUSPENDED: 403,
  TOO_MANY_ATTEMPTS: 429,
  SESSION_NOT_FOUND: 401,
  SESSION_REVOKED: 401,
  SESSION_EXPIRED: 401,
  REFRESH_REUSE_DETECTED: 401,
  WEAK_PASSWORD: 422,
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
  SESSION_NOT_FOUND: "auth:errors.SESSION_NOT_FOUND",
  SESSION_REVOKED: "auth:errors.SESSION_REVOKED",
  SESSION_EXPIRED: "auth:errors.SESSION_EXPIRED",
  REFRESH_REUSE_DETECTED: "auth:errors.REFRESH_REUSE_DETECTED",
  WEAK_PASSWORD: "auth:errors.WEAK_PASSWORD",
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
