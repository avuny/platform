// NEW: packages/hono/src/middleware/request-logger.ts
// Register first: app.use("*", requestLogger())
import { randomUUID } from "node:crypto"
import { createMiddleware } from "hono/factory"
import { logger, type Logger } from "@avuny/logger"

// The entry injects a logger constructed from validated config
// (#162); the import-time singleton remains the default for
// existing callers.
// The client x-request-id rule is NOT this PR's to define. It is #293's
// (`packages/hono/src/middlewares/request-logger.ts`, parent #136 decision 6):
// honoured only when it matches ^[A-Za-z0-9._-]{1,64}$, anything else
// (absent, oversized, unsafe) replaced with a generated id, never truncated
// and trusted. Copied here verbatim - same pattern, same bounds, same helper
// name - so that when #293 lands it replaces this block with an identical
// rule instead of the two disagreeing. Do not widen it here.
const REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{1,64}$/

export const isValidRequestId = (value: string | undefined): value is string =>
  value !== undefined && REQUEST_ID_PATTERN.test(value)

export const requestLogger = (injected: Logger = logger) =>
  createMiddleware(async (c, next) => {
    const incoming = c.req.header("x-request-id")
    const requestId = isValidRequestId(incoming) ? incoming : randomUUID()
    const log = injected.child({
      requestId,
      method: c.req.method,
      path: c.req.path,
    })

    // Published for getRequestId(): the effective id, after validation, so a
    // route and its log line always carry the same value.
    c.set("requestId", requestId)
    c.set("logger", log)
    c.header("x-request-id", requestId)

    const start = performance.now()
    await next()

    const status = c.res.status
    log[status >= 500 ? "error" : "info"](
      {
        status,
        durationMs: Math.round(performance.now() - start),
        userId: c.var.user?.id,
        organizationId: c.var.organizationId,
      },
      "request completed"
    )
  })
