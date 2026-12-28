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

  it("keeps a 64-character id: the boundary #293 sets", async () => {
    const app = new Hono()
    app.use(requestLogger(fakeLogger()))
    app.get("/", (c) => c.json({ id: getRequestId(c) }))
    const atLimit = "a".repeat(64)
    const res = await app.request("/", { headers: { "x-request-id": atLimit } })
    expect(await res.json()).toEqual({ id: atLimit })
  })

  it("replaces a 65-character id, the length #309's test uses", async () => {
    // #309's OVERSIZED_ID is "a".repeat(65) and asserts the generated id is
    // used. A wider rule here would keep that string and turn #309 red the
    // moment it rebases, which is why this file copies #293's 64-character
    // bound instead of choosing its own.
    const app = new Hono()
    app.use(requestLogger(fakeLogger()))
    app.get("/", (c) => c.json({ id: getRequestId(c) }))
    const res = await app.request("/", { headers: { "x-request-id": "a".repeat(65) } })
    const body = (await res.json()) as { id: string }
    expect(body.id).toMatch(/^[0-9a-f-]{36}$/)
    expect(res.headers.get("x-request-id")).toBe(body.id)
  })

  it("replaces an id with a colon, which the rule does not accept", async () => {
    const app = new Hono()
    app.use(requestLogger(fakeLogger()))
    app.get("/", (c) => c.json({ id: getRequestId(c) }))
    const res = await app.request("/", { headers: { "x-request-id": "trace:abc.123" } })
    const body = (await res.json()) as { id: string }
    expect(body.id).toMatch(/^[0-9a-f-]{36}$/)
  })

  it("replaces an id with a character outside the accepted class", async () => {
    const app = new Hono()
    app.use(requestLogger(fakeLogger()))
    app.get("/", (c) => c.json({ id: getRequestId(c) }))
    const res = await app.request("/", { headers: { "x-request-id": "bad id with spaces!" } })
    const body = (await res.json()) as { id: string }
    expect(body.id).toMatch(/^[0-9a-f-]{36}$/)
    expect(res.headers.get("x-request-id")).toBe(body.id)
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
      requestId: null,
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
      requestId: null,
    })
    expect(log).toHaveBeenCalledTimes(1)
  })
})

describe("the 500 log line never carries the exception text (#136)", () => {
  it("keeps a secret out of everything the logger receives", async () => {
    const calls: unknown[][] = []
    const logger = {
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn((...args: unknown[]) => {
        calls.push(args)
      }),
      child: () => logger,
    } as never
    const secret = "otp-482913-super-secret"
    const app = new Hono()
    app.use(requestLogger(logger))
    app.get("/", () => {
      throw new Error(`provider rejected token=${secret}`)
    })
    app.onError(createOnError())
    const res = await app.request("/")
    expect(res.status).toBe(500)
    expect(await res.json()).toMatchObject({ code: "SERVER_ERROR" })
    // Nothing the logger saw - message argument or structured fields - may
    // contain the exception text.
    const seen = JSON.stringify(calls)
    expect(seen).not.toContain(secret)
    expect(seen).toContain("request failed")
    // The frames are still there, so a 500 can be diagnosed: the throw site is
    // in the logged stack, and the message line above it is not.
    expect(seen).toContain("at ")
    // The header line ("Error: <message>") is dropped with the message in it;
    // the name is still logged as its own field.
    expect(seen).not.toContain("Error: ")
  })
})

describe("error bodies carry the request id (#136 criterion 6)", () => {
  it("a 404 through the real requestLogger carries the effective id", async () => {
    const app = new Hono()
    app.use(requestLogger(fakeLogger()))
    app.notFound(createNotFound())
    const res = await app.request("/missing", { headers: { "x-request-id": "req-404" } })
    expect((await res.json()) as { requestId: string }).toMatchObject({ requestId: "req-404" })
  })

  it("a 500 through the real requestLogger carries the effective id", async () => {
    const app = new Hono()
    app.use(requestLogger(fakeLogger()))
    app.get("/", () => {
      throw new Error("boom")
    })
    app.onError(createOnError())
    const res = await app.request("/", { headers: { "x-request-id": "req-500" } })
    expect((await res.json()) as { requestId: string }).toMatchObject({ requestId: "req-500" })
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
