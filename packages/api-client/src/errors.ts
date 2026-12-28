// Error normalisation for generated-client calls. Wire shapes in
// platform today (books-derived, used-only):
// - auth/product errors: { error, messageKey, msg } — code + stable
//   i18n key; `msg` is server-localised display text, never parsed.
// - validation (contracts apiValidationErrorSchema):
//   { success: false, type: "validation", code: "VALIDATION_ERROR",
//     message, errors: [{ path, code, message }] }
// - kit shape: { code, messageKey, fieldErrors? }
// The kit never owns translations (D-0004): hosts resolve
// messageKey through their i18n layer.

export interface ApiFieldError {
  /** Stable rule/code for the field, e.g. a zod issue code. */
  code: string;
  /** i18n key when the server supplied one; hosts fall back to code. */
  messageKey?: string;
}

export class ApiError extends Error {
  readonly code: string;
  readonly messageKey: string;
  readonly status?: number;
  readonly fieldErrors?: Record<string, ApiFieldError>;
  /** Seconds from a valid `Retry-After` header (429/503), if sent. */
  readonly retryAfterSeconds?: number;

  constructor(init: {
    code: string;
    messageKey?: string;
    status?: number;
    fieldErrors?: Record<string, ApiFieldError>;
    retryAfterSeconds?: number;
  }) {
    super(init.code);
    this.name = "ApiError";
    this.code = init.code;
    this.messageKey = init.messageKey ?? init.code;
    this.status = init.status;
    this.fieldErrors = init.fieldErrors;
    this.retryAfterSeconds = init.retryAfterSeconds;
  }
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null;

const asString = (v: unknown): string | undefined =>
  typeof v === "string" && v.length > 0 ? v : undefined;

function fieldErrorsFromValidation(
  errors: unknown,
): Record<string, ApiFieldError> | undefined {
  if (!Array.isArray(errors)) return undefined;
  const out: Record<string, ApiFieldError> = {};
  for (const issue of errors) {
    if (!isRecord(issue) || !Array.isArray(issue.path)) continue;
    const field = issue.path.map(String).join(".");
    if (!field || out[field]) continue;
    out[field] = {
      code: asString(issue.code) ?? "VALIDATION_ERROR",
      messageKey: asString(issue.messageKey),
    };
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function fieldErrorsFromRecord(
  value: unknown,
): Record<string, ApiFieldError> | undefined {
  if (!isRecord(value)) return undefined;
  const out: Record<string, ApiFieldError> = {};
  for (const [field, raw] of Object.entries(value)) {
    if (typeof raw === "string") out[field] = { code: raw };
    else if (isRecord(raw) && asString(raw.code)) {
      out[field] = {
        code: asString(raw.code) as string,
        messageKey: asString(raw.messageKey),
      };
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * Parse a `Retry-After` header (RFC 9110): delta-seconds or
 * HTTP-date. Invalid values are ignored (undefined), never throw;
 * a past date clamps to 0.
 */
export function parseRetryAfter(
  header: string | null | undefined,
  now: number = Date.now(),
): number | undefined {
  if (!header) return undefined;
  const value = header.trim();
  if (/^\d+$/.test(value)) return Number(value);
  const at = Date.parse(value);
  if (Number.isNaN(at)) return undefined;
  return Math.max(0, Math.ceil((at - now) / 1000));
}

/** Normalise any thrown/wire value into an ApiError. Never throws. */
export function parseApiError(
  value: unknown,
  status?: number,
  retryAfterSeconds?: number,
): ApiError {
  if (value instanceof ApiError) return value;
  if (isRecord(value)) {
    const code =
      asString(value.code) ?? asString(value.error) ?? "UNKNOWN_ERROR";
    return new ApiError({
      code,
      messageKey: asString(value.messageKey),
      status: status ?? (typeof value.status === "number" ? value.status : undefined),
      fieldErrors:
        fieldErrorsFromRecord(value.fieldErrors) ??
        fieldErrorsFromValidation(value.errors),
      retryAfterSeconds,
    });
  }
  return new ApiError({ code: "UNKNOWN_ERROR", status, retryAfterSeconds });
}

export const isApiError = (value: unknown): value is ApiError =>
  value instanceof ApiError;
