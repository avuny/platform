// Register first: app.use("*", requestLogger())
import { createMiddleware } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { logger, type Logger } from "@avuny/logger"

// Parent #136 decision 6: a client x-request-id is honoured only
// when it matches ^[A-Za-z0-9._-]{1,64}$; anything else (absent,
// oversized, unsafe characters) is replaced with a generated
// UUIDv7, never truncated-and-trusted. The id is echoed into logs,
// the response header and (via c.var.requestId) audit records.
const REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{1,64}$/

export const isValidRequestId = (value: string | undefined): value is string =>
  value !== undefined && REQUEST_ID_PATTERN.test(value)

// UUIDv7 (RFC 9562): 48-bit millisecond timestamp, version 7,
// variant 10xx, remaining bits random. Time-ordered so log lines
// sort by request start.
export function generateRequestId(now: number = Date.now()): string {
  const bytes = new Uint8Array(16)
  globalThis.crypto.getRandomValues(bytes)
  const timestamp = BigInt(now)
  for (let i = 0; i < 6; i++) {
    bytes[i] = Number((timestamp >> BigInt(40 - 8 * i)) & 0xffn)
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x70
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("")
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join("-")
}

// Parent #136 decision 6 levels: 5xx error, 4xx warn except
// 401/403/404/422 info, 2xx/3xx info.
const INFO_4XX = new Set([401, 403, 404, 422])
export function completionLevel(status: number): "error" | "warn" | "info" {
  if (status >= 500) return "error"
  if (status >= 400 && !INFO_4XX.has(status)) return "warn"
  return "info"
}

// The entry injects a logger constructed from validated config
// (#162); the import-time singleton remains the default for
// existing callers.
export const requestLogger = (injected: Logger = logger) =>
  createMiddleware(async (c, next) => {
    const incoming = c.req.header("x-request-id")
    const requestId = isValidRequestId(incoming)
      ? incoming
      : generateRequestId()
    const log = injected.child({
      requestId,
      method: c.req.method,
      path: c.req.path,
    })

    c.set("logger", log)
    c.set("requestId", requestId)
    c.header("x-request-id", requestId)

    const start = performance.now()
    let thrown: unknown
    let didThrow = false
    try {
      await next()
    } catch (error) {
      didThrow = true
      thrown = error
      throw error
    } finally {
      // Completion is logged exactly once, including when downstream
      // throws. Hono routes a downstream throw through onError and
      // exposes it as c.error (next() resolves); a throw out of
      // next() itself is captured above, tracked by didThrow so
      // `throw undefined`/`throw null` still log as failures. The
      // error is attached (serialised by @avuny/logger under
      // `error`) with its status only for an HTTPException,
      // else 500 when it escaped next(). A
      // non-object thrown value is logged by type only: its text
      // is message-like and must not carry secrets into logs.
      const failure = didThrow ? thrown : c.error
      const hasFailure = didThrow || c.error !== undefined
      // Only a recognised HTTPException may carry the completion
      // status: an arbitrary thrown Error/object with a `status`
      // property must not spoof a 2xx/4xx record for an escaped
      // throw (that is a 500/error, #136 decision 6).
      // Recognition must not throw: a hostile thrown Proxy's
      // getPrototypeOf trap would otherwise escape this finally,
      // mask the original throw and skip the completion log
      // (gate P2). Unrecognised = 500 below.
      let httpStatus: number | undefined
      try {
        if (
          failure instanceof HTTPException &&
          Number.isInteger(failure.status) &&
          failure.status >= 100 &&
          failure.status <= 599
        ) {
          httpStatus = failure.status
        }
      } catch {
        httpStatus = undefined
      }
      const thrownStatus = httpStatus
      const status = didThrow ? (thrownStatus ?? 500) : c.res.status
      const errorField = !hasFailure
        ? {}
        : failure !== null && typeof failure === "object"
          ? { error: failure }
          : {
              error: {
                thrownType: failure === null ? "null" : typeof failure,
              },
            }
      log[completionLevel(status)](
        {
          status,
          durationMs: Math.round(performance.now() - start),
          identityId: c.var.user?.id,
          organizationId: c.var.organizationId,
          ...errorField,
        },
        "request completed"
      )
    }
  })
