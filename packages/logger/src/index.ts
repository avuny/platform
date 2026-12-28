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
// The key may be bare, quoted (JSON text: {"token":"..."}) or
// backslash-escaped quoted (JSON embedded in a message string);
// the value may likewise be quoted or bare (gate F-2).
const SENSITIVE_PAIR =
  /(\\?["']?)\b(password|code|otp|token|accessToken|refreshToken|authorization|cookie|secret|identifier|email|phone|link|tokenEncrypted|hash|identifierHmac|to)\1(\s*[:=]\s*)(\\?"[^"]*\\?"|"[^"]*"|'[^']*'|[^\s,;}\]]+)/gi
const OTP_PHRASE = /\b(otp|code)(\s+is)?(\s+)(\d{4,8})\b/gi
// "token is <value>" phrasing (incl. assembled by %s format
// arguments, gate P1): redact a following secret-shaped value
// (contains a digit or token punctuation); plain words after
// the noun ("token expired") are preserved.
const SENSITIVE_PHRASE =
  /\b(password|token|secret|authorization|cookie)(\s+is)?(\s+)((?=[^\s,;}\]]*(?:\d|[-_./+=]))[^\s,;}\]]+)/gi
const BEARER = /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi
const JWT = /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g
const EMAIL = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g
// Phone recipients (#136 decision 7: mask destinations, last two
// digits may remain; gate P1). Context-aware: a recipient phrase
// ("sent to +1-212-555-0199", "recipient 2125550199") or a bare
// international number. Digit count is validated (7-15, E.164
// bounds) so dates/ids in ordinary messages are not masked.
const RECIPIENT_PHONE =
  /\b(to|recipient|phone|mobile|msisdn|destination)(\s+(?:is|number))?(\s*[:=]?\s*)(\+?[\d][\d\s().-]{5,}\d)/gi
const INTL_PHONE = /\+\d[\d\s().-]{6,}\d/g

function maskPhone(candidate: string): string | null {
  const digits = candidate.replace(/\D/g, "")
  if (digits.length < 7 || digits.length > 15) return null
  return `${CENSORED}${digits.slice(-2)}`
}

export function scrubSensitiveText(text: string): string {
  return text
    .replace(SENSITIVE_PAIR, `$1$2$1$3${CENSORED}`)
    .replace(OTP_PHRASE, `$1$2$3${CENSORED}`)
    .replace(SENSITIVE_PHRASE, `$1$2$3${CENSORED}`)
    .replace(BEARER, `Bearer ${CENSORED}`)
    .replace(JWT, CENSORED)
    .replace(EMAIL, CENSORED)
    .replace(RECIPIENT_PHONE, (match, noun, qualifier, separator, phone) => {
      const masked = maskPhone(phone)
      return masked === null
        ? match
        : `${noun}${qualifier ?? ""}${separator}${masked}`
    })
    .replace(INTL_PHONE, (match) => maskPhone(match) ?? match)
}

// Project any log payload into plain, redacted data, censoring
// sensitive keys at any depth (#136 decision 7). Plain objects,
// class instances, Maps and Sets are all traversed: a non-plain
// instance must not become a redaction bypass, since pino would
// JSON-encode its enumerable properties verbatim. Only own
// enumerable data properties are read, via descriptors, so getters
// and toJSON are never invoked; accessor properties are replaced
// with "[accessor]" rather than executed. Errors are serialised
// and redacted here at any depth (pino would otherwise emit {}).
// Dates project to their ISO string; built-ins with no own
// enumerable data properties (URL, RegExp) project to {} — log
// plain fields, not built-in instances. Typed arrays project
// their numeric indices like plain objects. Arrays are projected
// index-by-index from descriptors and Maps/Sets via intrinsic
// iteration, so an accessor element or an overridden
// Symbol.iterator/entries is never invoked (gate F-1).
// Bounded projection: a sparse array of length 2^32-1 must not
// expand into billions of log entries (gate F-3).
const MAX_ARRAY_ITEMS = 1000
// Shared projection budget (gate P2): arrays were capped, but a
// huge Map/Set/object (or deep nesting) traversed unbounded.
// Every projected node consumes budget; collections/objects also
// cap at MAX_COLLECTION_ITEMS entries with a truncation marker.
const MAX_COLLECTION_ITEMS = 1000
const MAX_PROJECTION_NODES = 10_000
const MAX_PROJECTION_DEPTH = 100

interface ProjectionBudget {
  remaining: number
}

// Bounded own-enumerable descriptor enumeration (gate P2):
// Object.getOwnPropertyDescriptors materialises a descriptor for
// every own property before any cap can apply, and for...in is
// no better against a hostile Proxy: the runtime checks each
// own key's descriptor to decide enumerability, so thousands of
// non-enumerable keys force a descriptor trap per key before
// any enumerable key is yielded and the item cap is reached.
// Reflect.ownKeys lists candidate keys without reading any
// descriptor; at most MAX_CANDIDATE_KEYS candidates are then
// examined (non-enumerable, symbol and skipped keys counting
// toward that budget, so the descriptor-trap count is bounded
// by it), each confirmed enumerable via its single descriptor
// read, and enumeration stops with a truncation marker as soon
// as either budget is exhausted. Symbol and non-enumerable
// keys were already dropped by the previous Object.entries
// path and stay dropped; inherited keys are never candidates.
// Residual limitation, named: Reflect.ownKeys materialises the
// complete own-key array before iteration begins — for a hostile
// Proxy (its trap returns the full list) and equally for an
// ordinary object with N own keys (the runtime builds an N-key
// array). No JS API enumerates own keys lazily (Object.keys and
// getOwnPropertyNames are likewise eager; for...in makes the
// runtime check every own key's descriptor, the bypass above),
// so the candidate cap bounds descriptor reads and projection
// work, NOT the initial O(N) key-list enumeration/allocation.
// Producers must bound payload size before logging; accepting
// that residual for arbitrary objects is an owner scope decision
// (escalated via the coordinator, PR #293 disposition), not a
// hard resource bound this package claims.
const MAX_CANDIDATE_KEYS = MAX_COLLECTION_ITEMS * 2

function ownEnumerableDescriptors(
  value: object,
  limit: number,
  skip?: ReadonlySet<string>
): {
  items: [string, PropertyDescriptor][]
  truncated: boolean
} {
  const items: [string, PropertyDescriptor][] = []
  let examined = 0
  for (const key of Reflect.ownKeys(value)) {
    if (examined >= MAX_CANDIDATE_KEYS) return { items, truncated: true }
    examined += 1
    if (typeof key !== "string" || skip?.has(key)) continue
    const descriptor = Object.getOwnPropertyDescriptor(value, key)
    if (!descriptor || !descriptor.enumerable) continue
    if (items.length >= limit) return { items, truncated: true }
    items.push([key, descriptor])
  }
  return { items, truncated: false }
}

// Fail-closed: projecting a hostile payload (e.g. a throwing
// Proxy trap) must never throw out of the logger and mask the
// caller's own error; the node projects to a marker instead.
function deepRedact(
  value: unknown,
  seen: WeakMap<object, unknown>,
  budget: ProjectionBudget = { remaining: MAX_PROJECTION_NODES },
  depth = 0
): unknown {
  try {
    return projectValue(value, seen, budget, depth)
  } catch {
    return "[unserialisable]"
  }
}

function projectValue(
  value: unknown,
  seen: WeakMap<object, unknown>,
  budget: ProjectionBudget,
  depth: number
): unknown {
  if (budget.remaining <= 0 || depth > MAX_PROJECTION_DEPTH) {
    return "[truncated]"
  }
  budget.remaining -= 1
  if (value === null || typeof value !== "object") {
    if (typeof value === "bigint") return value.toString()
    // Every projected string is scrubbed, not only message/stack:
    // a secret pair under `msg` or any other field is still a
    // secret in the log line (gate F-2).
    if (typeof value === "string") return scrubSensitiveText(value)
    // Functions/symbols are dropped, never carried into the
    // projected object: a surviving toJSON would be invoked by
    // JSON encoding and could reintroduce unredacted data.
    if (typeof value === "function" || typeof value === "symbol") {
      return undefined
    }
    return value
  }
  if (value instanceof Date) {
    // Intrinsics only: an own toISOString/getTime (data or
    // accessor) must never run or supply the projected string
    // (gate P2). A fake Date without the internal slot throws
    // here and projects to "[unserialisable]" via deepRedact.
    const time = Date.prototype.getTime.call(value)
    return Number.isNaN(time)
      ? null
      : scrubSensitiveText(Date.prototype.toISOString.call(value))
  }
  if (seen.has(value)) return "[circular]"
  if (Array.isArray(value)) {
    const out: unknown[] = []
    seen.set(value, out)
    // Descriptor-only: for...of would invoke an accessor element
    // (and a custom Symbol.iterator) and copy its return value
    // into the log unredacted (gate F-1).
    const lengthDescriptor = Object.getOwnPropertyDescriptor(value, "length")
    const length =
      lengthDescriptor && "value" in lengthDescriptor
        ? (lengthDescriptor.value as number)
        : 0
    const limit = Math.min(length, MAX_ARRAY_ITEMS)
    for (let index = 0; index < limit; index += 1) {
      const descriptor = Object.getOwnPropertyDescriptor(
        value,
        String(index)
      )
      if (!descriptor) {
        out.push(null)
      } else if (!("value" in descriptor)) {
        out.push("[accessor]")
      } else {
        out.push(deepRedact(descriptor.value, seen, budget, depth + 1))
      }
    }
    if (length > MAX_ARRAY_ITEMS) out.push("[truncated]")
    return out
  }
  if (value instanceof Error) return serialiseError(value, seen, budget, depth)
  if (value instanceof Map) {
    const out: Record<string, unknown> = {}
    seen.set(value, out)
    // Intrinsic iteration: an overridden entries/Symbol.iterator
    // on a subclass instance must never run during logging.
    let mapItems = 0
    let examined = 0
    for (const [key, entry] of Map.prototype.entries.call(value)) {
      // Every entry examined counts toward the candidate budget
      // before key-type filtering (gate P2): counting only
      // projected string keys let a Map of arbitrarily many
      // non-string keys iterate unbounded on the request path.
      if (examined >= MAX_CANDIDATE_KEYS) {
        out["[truncated]"] = true
        break
      }
      examined += 1
      // Non-string keys are dropped, never coerced: String(key)
      // would invoke attacker-controlled toString/Symbol.toPrimitive
      // during logging (gate F-3).
      if (typeof key !== "string") continue
      if (mapItems >= MAX_COLLECTION_ITEMS) {
        out["[truncated]"] = true
        break
      }
      mapItems += 1
      out[scrubSensitiveText(key)] = SENSITIVE_KEYS.has(key.toLowerCase())
        ? CENSORED
        : deepRedact(entry, seen, budget, depth + 1)
    }
    return out
  }
  if (value instanceof Set) {
    const out: unknown[] = []
    seen.set(value, out)
    for (const item of Set.prototype.values.call(value)) {
      if (out.length >= MAX_COLLECTION_ITEMS) {
        out.push("[truncated]")
        break
      }
      out.push(deepRedact(item, seen, budget, depth + 1))
    }
    return out
  }
  const out: Record<string, unknown> = {}
  seen.set(value, out)
  const { items, truncated } = ownEnumerableDescriptors(
    value,
    MAX_COLLECTION_ITEMS
  )
  for (const [key, descriptor] of items) {
    const safeKey = scrubSensitiveText(key)
    if (SENSITIVE_KEYS.has(key.toLowerCase())) {
      out[safeKey] = CENSORED
    } else if (!("value" in descriptor)) {
      out[safeKey] = "[accessor]"
    } else {
      out[safeKey] = deepRedact(descriptor.value, seen, budget, depth + 1)
    }
  }
  if (truncated) out["[truncated]"] = true
  return out
}

// Both keys: create-log.ts logs under `error`, pino convention is
// `err`; without the `error` serializer an Error serialises to {}
// (#292, parent #136 decision 6). The projection is built from
// descriptors only: the original Error is never handed to pino's
// standard serializer, which reads enumerable properties (invoking
// getters) and writes a marker onto the Error itself, so a hostile
// or frozen Error could throw inside logging and mask the caller's
// error (gate F-1). Message/stack/cause are read as data
// descriptors (own, then prototype for name/message/stack);
// accessor fields project to "[accessor]", never invoked. The
// cause chain is folded into message/stack, cycle-bounded, and
// custom properties are projected descriptor-only at any depth.
function descriptorValue(
  object: object,
  key: string,
  ownOnly: boolean
): {
  found: boolean
  accessor?: boolean
  value?: unknown
  get?: () => unknown
} {
  let current: object | null = object
  while (current !== null) {
    const descriptor = Object.getOwnPropertyDescriptor(current, key)
    if (descriptor) {
      return "value" in descriptor
        ? { found: true, value: descriptor.value }
        : { found: true, accessor: true, get: descriptor.get }
    }
    if (ownOnly) break
    current = Object.getPrototypeOf(current)
  }
  return { found: false }
}

// V8 installs `stack` as a lazy own accessor; that intrinsic
// getter (identical across Error instances) is the only accessor
// ever invoked, and only to materialise the stack string. Any
// other stack/message accessor is hostile-shaped and projects to
// "[accessor]" without running.
const V8_STACK_GETTER = Object.getOwnPropertyDescriptor(
  new Error("stack probe"),
  "stack"
)?.get

function errorTextField(error: Error, key: "message" | "stack"): string | undefined {
  const field = descriptorValue(error, key, false)
  if (!field.found) return undefined
  if (field.accessor) {
    if (key === "stack" && field.get !== undefined && field.get === V8_STACK_GETTER) {
      try {
        const value = field.get.call(error)
        return typeof value === "string"
          ? scrubSensitiveText(value)
          : undefined
      } catch {
        return "[accessor]"
      }
    }
    return "[accessor]"
  }
  return typeof field.value === "string"
    ? scrubSensitiveText(field.value)
    : undefined
}

function serialiseError(
  error: unknown,
  seen: WeakMap<object, unknown> = new WeakMap(),
  budget: ProjectionBudget = { remaining: MAX_PROJECTION_NODES },
  depth = 0
): unknown {
  try {
    return projectError(error, seen, budget, depth)
  } catch {
    return "[unserialisable]"
  }
}

function projectError(
  error: unknown,
  seen: WeakMap<object, unknown>,
  budget: ProjectionBudget,
  depth: number
): unknown {
  if (!(error instanceof Error)) {
    return deepRedact(error, seen, budget, depth)
  }
  if (seen.has(error)) return "[circular]"
  const out: Record<string, unknown> = {}
  seen.set(error, out)
  const name = descriptorValue(error, "name", false)
  out.type =
    name.found && !name.accessor && typeof name.value === "string"
      ? scrubSensitiveText(name.value)
      : "Error"
  let message = errorTextField(error, "message")
  let stack = errorTextField(error, "stack")
  // Fold the cause chain (descriptor-only, bounded, cycle-safe).
  const chain = new Set<object>([error])
  let current: Error = error
  for (let depth = 0; depth < 10; depth += 1) {
    const cause = descriptorValue(current, "cause", true)
    if (!cause.found) break
    if (cause.accessor) {
      message = `${message ?? ""}\nCaused by: [accessor]`
      break
    }
    const value = cause.value
    if (value instanceof Error) {
      if (chain.has(value)) {
        message = `${message ?? ""}\nCaused by: [circular]`
        break
      }
      chain.add(value)
      const causeMessage = errorTextField(value, "message")
      if (causeMessage !== undefined) {
        message = `${message ?? ""}\nCaused by: ${causeMessage}`
      }
      const causeStack = errorTextField(value, "stack")
      if (causeStack !== undefined) {
        stack = `${stack ?? ""}\nCaused by: ${causeStack}`
      }
      current = value
    } else if (typeof value === "string" || typeof value === "number") {
      message = `${message ?? ""}\nCaused by: ${scrubSensitiveText(String(value))}`
      break
    } else {
      break
    }
  }
  if (message !== undefined) out.message = message
  if (stack !== undefined) out.stack = stack
  // Same bounded, capped enumeration as plain objects
  // (gate P2); the cause chain is folded into message/stack
  // above, so cause is skipped rather than emitted twice.
  const { items, truncated } = ownEnumerableDescriptors(
    error,
    MAX_COLLECTION_ITEMS,
    new Set(["type", "message", "stack", "cause"])
  )
  for (const [key, descriptor] of items) {
    const safeKey = scrubSensitiveText(key)
    if (SENSITIVE_KEYS.has(key.toLowerCase())) {
      out[safeKey] = CENSORED
    } else if (!("value" in descriptor)) {
      out[safeKey] = "[accessor]"
    } else {
      out[safeKey] = deepRedact(descriptor.value, seen, budget, depth + 1)
    }
  }
  if (truncated) out["[truncated]"] = true
  return out
}

const REDACT_PATHS = [
  "req.headers.authorization",
  "req.headers.cookie",
  ...SENSITIVE_KEY_NAMES.flatMap((key) => [key, `*.${key}`, `*.*.${key}`]),
]

// Pino interpolates %s-style format arguments AFTER the
// logMethod hook, so scrubbing each argument in isolation cannot
// see the assembled secret ("verification code %s" + "123456"
// only becomes a code once formatted — gate P1). Format here,
// scrub the fully assembled message, and hand pino a single
// message with no format arguments left to interpolate. Mirrors
// quick-format-unescaped for the specifiers pino supports;
// unconsumed arguments are dropped, as pino drops them. Object
// arguments are projected through deepRedact first, so %j/%o/%O
// (and %s of an object) cannot smuggle unredacted fields or
// invoke toJSON/getters.
function formatArgument(specifier: string, arg: unknown): string {
  try {
    switch (specifier) {
      case "d":
      case "i":
      case "f": {
        // Primitives only (gate P2): Number(arg)/String(arg) on an
        // object invokes Symbol.toPrimitive/valueOf/toString
        // (including accessors) during logging. Non-primitives
        // format as NaN without touching user conversion hooks.
        if (
          typeof arg !== "number" &&
          typeof arg !== "bigint" &&
          typeof arg !== "string" &&
          typeof arg !== "boolean" &&
          arg !== null &&
          arg !== undefined
        ) {
          return "NaN"
        }
        if (specifier === "d") return String(Number(arg))
        if (specifier === "i") return String(Number.parseInt(String(arg), 10))
        return String(Number.parseFloat(String(arg)))
      }
      case "j":
      case "o":
      case "O":
        return JSON.stringify(deepRedact(arg, new WeakMap())) ?? "undefined"
      default:
        if (arg !== null && typeof arg === "object") {
          return JSON.stringify(deepRedact(arg, new WeakMap())) ?? "undefined"
        }
        if (typeof arg === "function" || typeof arg === "symbol") {
          return `[${typeof arg}]`
        }
        return String(arg)
    }
  } catch {
    return "[unserialisable]"
  }
}

function formatMessage(message: string, args: unknown[]): string {
  let index = 0
  return message.replace(/%[%sdifjoO]/g, (match) => {
    if (match === "%%") return "%"
    if (index >= args.length) return match
    const arg = args[index]
    index += 1
    return formatArgument(match[1], arg)
  })
}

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
      // Signatures: (msg, ...formatArgs) or
      // (object, msg, ...formatArgs). Assemble + scrub the
      // message here (gate P1); never leave format arguments
      // for pino to interpolate after the scrub.
      const [first, second, ...rest] = args as unknown[]
      if (typeof first === "string") {
        const message = scrubSensitiveText(
          formatMessage(first, (args as unknown[]).slice(1))
        )
        method.apply(this, [message] as typeof args)
        return
      }
      if (typeof second === "string") {
        const message = scrubSensitiveText(formatMessage(second, rest))
        method.apply(this, [first, message] as typeof args)
        return
      }
      method.apply(this, args)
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
