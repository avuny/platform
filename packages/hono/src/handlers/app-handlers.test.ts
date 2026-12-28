import { describe, expect, it, vi } from "vitest"
import { Hono } from "hono"
import { requestLogger } from "../middlewares/request-logger.js"
import {
  BEARER_AUTH,
  bearerAuthScheme,
  createNotFound,
  createOnError,
  getRequestId,
} from "./app-handlers.js"

const fakeLogger = () =>
  ({
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    child: () => fakeLogger(),
  }) as never

describe("getRequestId", () => {
  // Unit: the helper reads the context value, whatever publishes it.
  it("reads the context value, not the raw header", async () => {
    const app = new Hono()
    app.use("*", async (c, next) => {
      c.set("requestId", "effective-1")
      await next()
    })
    app.get("/", (c) => c.text(String(getRequestId(c))))
    const res = await app.request("/", { headers: { "x-request-id": "raw-client-id" } })
    expect(await res.text()).toBe("effective-1")
  })

  // Integration: the real producer. A test-only middleware here would prove
  // the double, not requestLogger, which is exactly how the missing
  // c.set("requestId", ...) went unnoticed in the first place.
  it("returns the id the real requestLogger publishes", async () => {
    const app = new Hono()
    app.use(requestLogger(fakeLogger()))
    app.get("/", (c) => c.json({ id: getRequestId(c) }))
    const res = await app.request("/", { headers: { "x-request-id": "req-abc.123" } })
    expect(await res.json()).toEqual({ id: "req-abc.123" })
    expect(res.headers.get("x-request-id")).toBe("req-abc.123")
  })

  it("returns the generated id when the client sends an unsafe one", async () => {
    const app = new Hono()
    app.use(requestLogger(fakeLogger()))
    app.get("/", (c) => c.json({ id: getRequestId(c) }))
    const unsafe = "bad id with spaces!"
    const res = await app.request("/", { headers: { "x-request-id": unsafe } })
    const body = (await res.json()) as { id: string }
    expect(body.id).not.toBe(unsafe)
    expect(body.id).toMatch(/^[0-9a-f-]{36}$/)
    // The response header and the context value are the same effective id.
    expect(res.headers.get("x-request-id")).toBe(body.id)
  })

  it("returns the generated id when the client header is oversized", async () => {
    const app = new Hono()
    app.use(requestLogger(fakeLogger()))
    app.get("/", (c) => c.json({ id: getRequestId(c) }))
    const res = await app.request("/", { headers: { "x-request-id": "a".repeat(129) } })
    const body = (await res.json()) as { id: string }
    expect(body.id).toMatch(/^[0-9a-f-]{36}$/)
  })

  it("answers null when no middleware published an id", async () => {
    const app = new Hono()
    app.get("/", (c) => c.json({ id: getRequestId(c) }))
    const res = await app.request("/", { headers: { "x-request-id": "raw-client-id" } })
    // Fail-safe: no effective id is null, never the client's string.
    expect(await res.json()).toEqual({ id: null })
  })
})

describe("createNotFound", () => {
  it("answers the JSON 404 body", async () => {
    const app = new Hono()
    app.notFound(createNotFound())
    const res = await app.request("/nope")
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({
      success: false,
      type: "not_found",
      code: "NOT_FOUND",
      message: "Route not found",
    })
  })
})

describe("createOnError", () => {
  it("answers the JSON 500 body and logs exactly one error line", async () => {
    const log = vi.fn()
    const app = new Hono()
    app.use("*", async (c, next) => {
      c.set("logger", { info: vi.fn(), warn: vi.fn(), error: log, child: vi.fn() } as never)
      await next()
    })
    app.get("/", () => {
      throw new Error("boom")
    })
    app.onError(createOnError())
    const res = await app.request("/")
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({
      success: false,
      type: "server",
      code: "SERVER_ERROR",
      message: "Internal server error",
    })
    expect(log).toHaveBeenCalledTimes(1)
  })
})

describe("bearer scheme", () => {
  it("names the scheme routes declare and describes it for the document", () => {
    expect(BEARER_AUTH).toBe("bearerAuth")
    expect(bearerAuthScheme()).toEqual({
      type: "http",
      scheme: "bearer",
      bearerFormat: "JWT",
    })
  })
})
