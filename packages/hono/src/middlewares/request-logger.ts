// NEW: packages/hono/src/middleware/request-logger.ts
// Register first: app.use("*", requestLogger())
import { randomUUID } from "node:crypto"
import { createMiddleware } from "hono/factory"
import { logger, type Logger } from "@avuny/logger"

// The entry injects a logger constructed from validated config
// (#162); the import-time singleton remains the default for
// existing callers.
// A client-supplied request id is echoed back and written to every log line
// for the request, so it has to be a value that cannot break a log line or a
// header: bounded length, and a conservative character set. Anything else is
// replaced, not truncated - a truncated id is still attacker-chosen.
const MAX_REQUEST_ID_LENGTH = 128
const SAFE_REQUEST_ID = /^[A-Za-z0-9._:-]+$/

export const effectiveRequestId = (raw: string | undefined): string =>
  raw && raw.length <= MAX_REQUEST_ID_LENGTH && SAFE_REQUEST_ID.test(raw)
    ? raw
    : randomUUID()

export const requestLogger = (injected: Logger = logger) =>
  createMiddleware(async (c, next) => {
    const requestId = effectiveRequestId(c.req.header("x-request-id"))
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
