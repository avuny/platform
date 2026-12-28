import { describe, expect, it, vi } from "vitest"
import { Hono } from "hono"
import {
  BEARER_AUTH,
  bearerAuthScheme,
  createNotFound,
  createOnError,
  getRequestId,
} from "./app-handlers.js"

describe("getRequestId", () => {
  it("reads the id requestLogger published, not the raw header", async () => {
    const app = new Hono()
    app.use("*", async (c, next) => {
      c.set("requestId", "effective-1")
      await next()
    })
    app.get("/", (c) => c.text(String(getRequestId(c))))
    const res = await app.request("/", { headers: { "x-request-id": "raw-client-id" } })
    expect(await res.text()).toBe("effective-1")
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
