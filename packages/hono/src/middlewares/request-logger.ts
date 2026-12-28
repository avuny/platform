// Register first: app.use("*", requestLogger())
import { randomUUID } from "node:crypto"
import { createMiddleware } from "hono/factory"
import { logger, type Logger } from "@avuny/logger"

// A client-supplied id is echoed into logs, the response header and
// (via c.var.requestId) audit records, so it is accepted only when
// bounded and header/log safe (#292, parent #136). Anything else is
// replaced, never truncated-and-trusted.
const REQUEST_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/

export const isValidRequestId = (value: string | undefined): value is string =>
  value !== undefined && REQUEST_ID_PATTERN.test(value)

// The entry injects a logger constructed from validated config
// (#162); the import-time singleton remains the default for
// existing callers.
export const requestLogger = (injected: Logger = logger) =>
  createMiddleware(async (c, next) => {
    const incoming = c.req.header("x-request-id")
    const requestId = isValidRequestId(incoming) ? incoming : randomUUID()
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
    try {
      await next()
    } catch (error) {
      thrown = error
      throw error
    } finally {
      // Completion is logged exactly once, including when downstream
      // throws. Hono routes a downstream throw through onError and
      // exposes it as c.error (next() resolves); a throw out of
      // next() itself is captured above. Either way the error is
      // attached (serialised by @avuny/logger under `error`) with
      // its status when it carries one (HTTPException), else 500
      // when it escaped next().
      const failure = thrown ?? c.error
      const failureStatus =
        failure !== null && typeof failure === "object"
          ? (failure as { status?: unknown }).status
          : undefined
      const thrownStatus =
        typeof failureStatus === "number" ? failureStatus : undefined
      const status = thrown === undefined ? c.res.status : (thrownStatus ?? 500)
      log[status >= 500 ? "error" : "info"](
        {
          status,
          durationMs: Math.round(performance.now() - start),
          userId: c.var.user?.id,
          organizationId: c.var.organizationId,
          ...(failure === undefined ? {} : { error: failure }),
        },
        "request completed"
      )
    }
  })
