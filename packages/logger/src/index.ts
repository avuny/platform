import pino, {
  type DestinationStream,
  type Logger,
  type LoggerOptions,
} from "pino"

// Fail-closed (#162, programme #136 decision 2): an unset NODE_ENV
// is NOT development. Permissive behaviour (pretty transport, debug
// level) requires explicit development; the entry validates env via
// parseEnv before constructing its logger from typed config.
const env = process.env.NODE_ENV ?? "production"
const isDev = env === "development"
const isTest = env === "test"

const level =
  process.env.LOG_LEVEL ?? (isTest ? "silent" : isDev ? "debug" : "info")

// Parent #136 decision 7: redact by key name at ANY depth. Pino
// redact paths stop at a fixed depth, so the guarantee is enforced
// by deepRedact below (formatter for log objects, serializer for
// errors); the paths config stays as defence in depth. `to` is
// kept from the books original (message recipient).
const SENSITIVE_KEY_NAMES = [
  "password",
  "code",
  "otp",
  "token",
  "accessToken",
  "refreshToken",
  "authorization",
  "cookie",
  "secret",
  "identifier",
  "email",
  "phone",
  "link",
  "tokenEncrypted",
  "hash",
  "identifierHmac",
  "to",
]
const SENSITIVE_KEYS = new Set(
  SENSITIVE_KEY_NAMES.map((key) => key.toLowerCase())
)

const CENSORED = "[redacted]"

// Message strings must never carry codes/tokens/recipients (#136
// decision 7). Producers must not put them there; this scrub is the
// fail-closed backstop for the shapes that can be recognised:
// key=value / key: value pairs for sensitive keys, "otp/code 123456"
// phrasing, Bearer credentials, JWTs and email addresses. It is
// applied to the log message and to serialised error message/stack.
const SENSITIVE_PAIR =
  /\b(password|code|otp|token|accessToken|refreshToken|authorization|cookie|secret|identifier|email|phone|link|tokenEncrypted|hash|identifierHmac)(\s*[:=]\s*)("[^"]*"|'[^']*'|[^\s,;}\]]+)/gi
const OTP_PHRASE = /\b(otp|code)(\s+is)?(\s+)(\d{4,8})\b/gi
const BEARER = /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi
const JWT = /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g
const EMAIL = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g

export function scrubSensitiveText(text: string): string {
  return text
    .replace(SENSITIVE_PAIR, `$1$2${CENSORED}`)
    .replace(OTP_PHRASE, `$1$2$3${CENSORED}`)
    .replace(BEARER, `Bearer ${CENSORED}`)
    .replace(JWT, CENSORED)
    .replace(EMAIL, CENSORED)
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== "object") return false
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

// Deep-clone plain objects/arrays, censoring sensitive keys at any
// depth. Error instances under `err`/`error` are left for the
// serializer below; an Error under any other key is serialised and
// redacted here (pino would otherwise emit {}). Other class
// instances pass through untouched for pino's JSON encoding.
function deepRedact(value: unknown, seen: WeakMap<object, unknown>): unknown {
  if (Array.isArray(value)) {
    if (seen.has(value)) return "[circular]"
    const out: unknown[] = []
    seen.set(value, out)
    for (const item of value) out.push(deepRedact(item, seen))
    return out
  }
  if (value instanceof Error) return serialiseError(value)
  if (!isPlainObject(value)) return value
  if (seen.has(value)) return "[circular]"
  const out: Record<string, unknown> = {}
  seen.set(value, out)
  for (const [key, entry] of Object.entries(value)) {
    if (SENSITIVE_KEYS.has(key.toLowerCase())) {
      out[key] = CENSORED
    } else if ((key === "err" || key === "error") && entry instanceof Error) {
      out[key] = entry
    } else {
      out[key] = deepRedact(entry, seen)
    }
  }
  return out
}

// Both keys: create-log.ts logs under `error`, pino convention is
// `err`; without the `error` serializer an Error serialises to {}
// (#292, parent #136 decision 6). The standard serializer folds
// the cause chain into message/stack and copies custom properties;
// the result is deep-redacted and its message/stack scrubbed, so a
// secret on the error, in a nested custom property, or inside the
// message text does not reach the log line.
function serialiseError(error: unknown): unknown {
  if (!(error instanceof Error)) {
    return deepRedact(error, new WeakMap())
  }
  const serialised = pino.stdSerializers.err(error) as Record<
    string,
    unknown
  >
  // stdSerializers.err returns a shaped object with a custom
  // prototype; spread to plain so deepRedact traverses it.
  const redacted = deepRedact({ ...serialised }, new WeakMap()) as Record<
    string,
    unknown
  >
  for (const field of ["message", "stack"] as const) {
    if (typeof redacted[field] === "string") {
      redacted[field] = scrubSensitiveText(redacted[field])
    }
  }
  return redacted
}

const REDACT_PATHS = [
  "req.headers.authorization",
  "req.headers.cookie",
  ...SENSITIVE_KEY_NAMES.flatMap((key) => [key, `*.${key}`, `*.*.${key}`]),
]

const baseOptions: LoggerOptions = {
  level,
  base: { service: process.env.SERVICE_NAME ?? "avuny-api", env },
  timestamp: pino.stdTimeFunctions.isoTime,
  serializers: {
    err: serialiseError,
    error: serialiseError,
  },
  formatters: {
    log: (object) => deepRedact(object, new WeakMap()) as typeof object,
  },
  hooks: {
    logMethod(args, method) {
      const scrubbed = args.map((arg) =>
        typeof arg === "string" ? scrubSensitiveText(arg) : arg
      )
      method.apply(this, scrubbed as typeof args)
    },
  },
  redact: {
    paths: REDACT_PATHS,
    censor: CENSORED,
  },
  ...(isDev && {
    transport: {
      target: "pino-pretty",
      options: {
        colorize: true,
        translateTime: "SYS:HH:MM:ss",
        ignore: "service,env",
      },
    },
  }),
}

export function createLogger(
  overrides: LoggerOptions = {},
  destination?: DestinationStream
): Logger {
  return destination
    ? pino({ ...baseOptions, ...overrides }, destination)
    : pino({ ...baseOptions, ...overrides })
}

export const logger = createLogger()

export type { Logger }
