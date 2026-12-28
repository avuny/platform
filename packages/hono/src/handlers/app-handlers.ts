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
export const createOnError = (): ErrorHandler => (err, c) => {
  logHttpRequest({ c, level: "error", error: err, msg: err.message })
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
