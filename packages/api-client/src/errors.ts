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
import { setFieldError } from "./field-errors.js";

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
    if (!field || Object.hasOwn(out, field)) continue;
    setFieldError(out, field, {
      code: asString(issue.code) ?? "VALIDATION_ERROR",
      messageKey: asString(issue.messageKey),
    });
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function fieldErrorsFromRecord(
  value: unknown,
): Record<string, ApiFieldError> | undefined {
  if (!isRecord(value)) return undefined;
  const out: Record<string, ApiFieldError> = {};
  for (const [field, raw] of Object.entries(value)) {
    if (typeof raw === "string") setFieldError(out, field, { code: raw });
    else if (isRecord(raw) && asString(raw.code)) {
      setFieldError(out, field, {
        code: asString(raw.code) as string,
        messageKey: asString(raw.messageKey),
      });
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/** Upper bound for `retryAfterSeconds`: 7 days. Larger header
 * values clamp to this instead of losing precision or overflowing. */
export const MAX_RETRY_AFTER_SECONDS = 604_800;

// RFC 9110 HTTP-date forms only (IMF-fixdate, RFC 850, asctime),
// parsed manually with UTC semantics: `Date.parse` treats zone-less
// asctime as local time, normalises impossible dates (30 Feb), and
// misreads RFC 850 two-digit years. It also accepts malformed
// values such as "-1" or ISO date-only strings, which must be
// ignored, not honoured.
const MONTHS: Record<string, number> = {
  Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5,
  Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11,
};
const WEEKDAYS: Record<string, number> = {
  Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6,
  Sunday: 0, Monday: 1, Tuesday: 2, Wednesday: 3,
  Thursday: 4, Friday: 5, Saturday: 6,
};
const WEEKDAY_SHORT = "(Mon|Tue|Wed|Thu|Fri|Sat|Sun)";
const IMF_FIXDATE = new RegExp(
  `^${WEEKDAY_SHORT}, (\\d{2}) ([A-Z][a-z]{2}) (\\d{4}) (\\d{2}):(\\d{2}):(\\d{2}) GMT$`,
);
const RFC_850 =
  /^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday), (\d{2})-([A-Z][a-z]{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2}) GMT$/;
const ASCTIME = new RegExp(
  `^${WEEKDAY_SHORT} ([A-Z][a-z]{2}) ([ \\d]\\d) (\\d{2}):(\\d{2}):(\\d{2}) (\\d{4})$`,
);

function utcMillis(
  year: number, monthName: string, day: number,
  hour: number, minute: number, second: number,
  weekday?: string,
): number | undefined {
  const month = MONTHS[monthName];
  if (month === undefined) return undefined;
  if (hour > 23 || minute > 59 || second > 60) return undefined;
  // Leap second (RFC 9110 time-of-day allows 60 only at 23:59:60):
  // validate the calendar date/weekday at 23:59:59, since the
  // normalised instant is next-day 00:00:00 and would fail both.
  const leap = second === 60;
  if (leap && (hour !== 23 || minute !== 59)) return undefined;
  const at =
    Date.UTC(year, month, day, hour, minute, leap ? 59 : second) +
    (leap ? 1000 : 0);
  const d = new Date(leap ? at - 1000 : at);
  // Reject normalised impossible dates (e.g. 30 Feb -> 2 Mar).
  if (
    d.getUTCFullYear() !== year || d.getUTCMonth() !== month ||
    d.getUTCDate() !== day
  ) {
    return undefined;
  }
  // RFC 5322 §3.3 (via RFC 9110 §5.6.7): an included day-of-week
  // must be the day implied by the date; a contradictory weekday
  // makes the value invalid, not merely redundant.
  if (weekday !== undefined && d.getUTCDay() !== WEEKDAYS[weekday]) {
    return undefined;
  }
  return at;
}

/** HTTP-date -> epoch ms (UTC), or undefined when invalid. */
function parseHttpDate(value: string, now: number): number | undefined {
  let m = IMF_FIXDATE.exec(value);
  if (m) return utcMillis(+m[4], m[3], +m[2], +m[5], +m[6], +m[7], m[1]);
  m = RFC_850.exec(value);
  if (m) {
    // RFC 9110: a two-digit year more than 50 years in the future is
    // the most recent past year with those digits.
    let year = 2000 + +m[4];
    const candidate = utcMillis(year, m[3], +m[2], +m[5], +m[6], +m[7]);
    if (candidate === undefined) return undefined;
    // Calendar boundary, not an average-day duration: exactly 50
    // calendar years ahead stays in the future century.
    const n = new Date(now);
    const limit = Date.UTC(
      n.getUTCFullYear() + 50, n.getUTCMonth(), n.getUTCDate(),
      n.getUTCHours(), n.getUTCMinutes(), n.getUTCSeconds(),
      n.getUTCMilliseconds(),
    );
    if (candidate > limit) year -= 100;
    // Weekday is checked against the resolved year, not the
    // future-century candidate the pivot may reinterpret.
    return utcMillis(year, m[3], +m[2], +m[5], +m[6], +m[7], m[1]);
  }
  m = ASCTIME.exec(value);
  if (m) return utcMillis(+m[7], m[2], +m[3], +m[4], +m[5], +m[6], m[1]);
  return undefined;
}

/**
 * Parse a `Retry-After` header (RFC 9110): delta-seconds or
 * HTTP-date. Invalid values are ignored (undefined), never throw;
 * a past date clamps to 0, oversized values clamp to
 * MAX_RETRY_AFTER_SECONDS.
 */
export function parseRetryAfter(
  header: string | null | undefined,
  now: number = Date.now(),
): number | undefined {
  if (!header) return undefined;
  const value = header.trim();
  if (/^\d+$/.test(value)) {
    // Compare as BigInt so huge digit strings clamp exactly instead
    // of losing precision or becoming Infinity via Number().
    const seconds = BigInt(value);
    return seconds > BigInt(MAX_RETRY_AFTER_SECONDS)
      ? MAX_RETRY_AFTER_SECONDS
      : Number(seconds);
  }
  const at = parseHttpDate(value, now);
  if (at === undefined) return undefined;
  return Math.min(
    MAX_RETRY_AFTER_SECONDS,
    Math.max(0, Math.ceil((at - now) / 1000)),
  );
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
