// NEW: packages/hono/src/middleware/request-logger.ts
// Register first: app.use("*", requestLogger())
import { randomUUID } from "node:crypto"
import { createMiddleware } from "hono/factory"
import { logger, type Logger } from "@avuny/logger"

// The entry injects a logger constructed from validated config
// (#162); the import-time singleton remains the default for
// existing callers.
export const requestLogger = (injected: Logger = logger) =>
  createMiddleware(async (c, next) => {
    const requestId = c.req.header("x-request-id") ?? randomUUID()
    const log = injected.child({
      requestId,
      method: c.req.method,
      path: c.req.path,
    })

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
