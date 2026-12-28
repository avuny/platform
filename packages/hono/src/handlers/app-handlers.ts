import type { Context, ErrorHandler, NotFoundHandler } from "hono"
import { logHttpRequest } from "../create-log.js"

/** The security scheme name routes declare in `security: [{ [BEARER_AUTH]: [] }]`. */
export const BEARER_AUTH = "bearerAuth" as const

/**
 * The bearer scheme for the app factory's OpenAPI components. Registered once
 * by the composition root; routes only name it through `BEARER_AUTH`.
 */
export const bearerAuthScheme = () => ({
  type: "http" as const,
  scheme: "bearer" as const,
  bearerFormat: "JWT" as const,
})

/**
 * The request id `requestLogger` validated and published, never the raw
 * client header: an absent, oversized or unsafe client value is replaced
 * there, and an audit row reading the header would disagree with the log line
 * and the response header for the same request.
 *
 * Null when the host never mounted `requestLogger` - there is no effective id
 * in that case, and null is the fail-safe answer.
 */
export const getRequestId = (c: Context): string | null => c.var.requestId ?? null

/** The JSON 404 body, matching the shape `globalErrorResponses` declares for 500. */
export const createNotFound = (): NotFoundHandler => (c) =>
  c.json(
    {
      success: false,
      type: "not_found",
      code: "NOT_FOUND",
      message: "Route not found",
      // #136 criterion 6: an error body carries the request id, so a user
      // reporting a 404 or a 500 can be matched to the log line. Null when
      // requestLogger is not mounted, never the raw client header.
      requestId: getRequestId(c),
    },
    404,
  )

/**
 * The JSON 500 body plus this app-level error log line. `logHttpRequest` is the
 * only logging path for a request, and it already prefers the logger the
 * composition root injected into the context, so this takes no logger option:
 * a second parameter here would be a second way to log the same error.
 */
/**
 * What may be logged about a thrown value, read without ever throwing.
 *
 * A route can throw anything: `throw null`, `throw undefined`, a hostile Proxy
 * whose `getPrototypeOf` or `get` trap throws. The handler's job is to answer a
 * JSON 500 whatever was thrown, so nothing in here may escape - every read is
 * guarded, and a read that fails means "not available", not "rethrow".
 *
 * The call frames of a thrown Error are kept, with everything before the first
 * frame dropped: a stack's header line repeats the message ("Error: <text>"),
 * and a message is the one part of an error that can carry a token, a code or a
 * recipient. The frames below it carry file, line and function and never the
 * message, and they are what makes a 500 diagnosable at all.
 */
/** An error class name that is safe to write to a structured log. */
const SAFE_ERROR_NAME = /^[A-Za-z_$][\w$.:-]{0,63}$/

/** A machine code that is safe to write to a structured log. */
const SAFE_ERROR_CODE = /^[A-Za-z0-9_.:-]{0,63}$/

const describeThrown = (err: unknown): { name: string; code?: string; stack?: string } => {
  if (err === null || (typeof err !== "object" && typeof err !== "function")) {
    return { name: "NonErrorThrown" }
  }
  try {
    const value = err as { name?: unknown; code?: unknown; stack?: unknown }
    // Bounded, identifier-safe values only: `name` and `code` are usually
    // chosen by the code, but a thrown object can carry any string there, and
    // an unbounded one is free text in a structured log - the same hole the
    // message had. Anything else is logged as Unclassified.
    const name =
      typeof value.name === "string" && SAFE_ERROR_NAME.test(value.name) ? value.name : "Unclassified"
    const code =
      typeof value.code === "string" && SAFE_ERROR_CODE.test(value.code) ? value.code : undefined
    const raw = typeof value.stack === "string" ? value.stack : undefined
    const frames = raw
      ?.split("\n")
      .filter((line) => /^\s+at\s/.test(line))
      .join("\n")
    return { name, code, stack: frames === "" ? undefined : frames }
  } catch {
    // A thrown Proxy can fail on any property read, including this one.
    return { name: "NonErrorThrown" }
  }
}

export const createOnError = (): ErrorHandler => (err, c) => {
  // The log message is a fixed string, never `err.message`. Redaction works on
  // structured fields, not on the message argument, and a provider or OTP error
  // can carry a token, a code or a recipient in its text (#136). What is logged
  // about the error is the shape a reader can act on - its class, its code and
  // its call frames - and never the message text.
  logHttpRequest({
    c,
    level: "error",
    msg: "request failed",
    error: describeThrown(err),
  })
  return c.json(
    {
      success: false,
      type: "server",
      code: "SERVER_ERROR",
      message: "Internal server error",
      requestId: getRequestId(c),
    },
    500,
  )
}
