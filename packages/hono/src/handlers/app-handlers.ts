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
 * The JSON 500 body plus exactly one error log line. `logHttpRequest` is the
 * only logging path for a request, and it already prefers the logger the
 * composition root injected into the context, so this takes no logger option:
 * a second parameter here would be a second way to log the same error.
 */
/**
 * The call frames of a thrown Error, with everything before the first frame
 * dropped. A stack's header line repeats the message ("Error: <text>"), and a
 * message is the one part of an error that can carry a token, a code or a
 * recipient; the frames below it carry file, line and function and never the
 * message. Keeping the frames is what makes a 500 diagnosable at all.
 *
 * Undefined when there is no stack, or when nothing in it is a frame.
 */
const stackFrames = (err: unknown): string | undefined => {
  if (!(err instanceof Error) || typeof err.stack !== "string") return undefined
  const frames = err.stack
    .split("\n")
    .filter((line) => /^\s+at\s/.test(line))
    .join("\n")
  return frames === "" ? undefined : frames
}

export const createOnError = (): ErrorHandler => (err, c) => {
  // The log message is a fixed string, never `err.message`. Redaction works on
  // structured fields, not on the message argument, and a provider or OTP
  // error can carry a token, a code or a recipient in its text (#136). What is
  // logged about the error is the shape a reader can act on: its class, its
  // code and its call frames - the first two are bounded values the code
  // chose, the frames are where it happened - and never the message text.
  const code = (err as { code?: unknown }).code
  logHttpRequest({
    c,
    level: "error",
    msg: "request failed",
    error: {
      name: err instanceof Error ? err.name : "NonErrorThrown",
      code: typeof code === "string" ? code : undefined,
      stack: stackFrames(err),
    },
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
