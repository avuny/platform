// #292 (parent #136): request-id validation, c.var.requestId, and
// completion logging in a finally path.
import { describe, expect, it, vi } from "vitest"
import { Hono } from "hono"
import { HTTPException } from "hono/http-exception"
import type { Logger } from "@avuny/logger"

import { isValidRequestId, requestLogger } from "./request-logger.js"

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

function fakeLogger() {
  const childLog = { info: vi.fn(), warn: vi.fn(), error: vi.fn() }
  const injected = { child: vi.fn(() => childLog) } as unknown as Logger
  return { childLog, injected }
}

describe("isValidRequestId", () => {
  it("accepts bounded safe ids and rejects the rest", () => {
    expect(isValidRequestId("req-123")).toBe(true)
    expect(isValidRequestId("a".repeat(128))).toBe(true)
    expect(isValidRequestId("a".repeat(129))).toBe(false)
    expect(isValidRequestId("")).toBe(false)
    expect(isValidRequestId(undefined)).toBe(false)
    expect(isValidRequestId("bad id with spaces")).toBe(false)
    expect(isValidRequestId("bad\r\nx-injected: 1")).toBe(false)
    expect(isValidRequestId("-leading-dash")).toBe(false)
  })
})

describe("requestLogger (#292)", () => {
  it("preserves a valid id, sets c.var.requestId, logs once", async () => {
    const { childLog, injected } = fakeLogger()
    const app = new Hono()
    app.use(requestLogger(injected))
    app.get("/", (c) => c.json({ requestId: c.var.requestId }))

    const res = await app.request("/", {
      headers: { "x-request-id": "req-292" },
    })

    expect(res.status).toBe(200)
    expect(res.headers.get("x-request-id")).toBe("req-292")
    expect(await res.json()).toEqual({ requestId: "req-292" })
    expect(injected.child).toHaveBeenCalledWith(
      expect.objectContaining({ requestId: "req-292" })
    )
    expect(childLog.info).toHaveBeenCalledOnce()
    expect(childLog.info).toHaveBeenCalledWith(
      expect.objectContaining({ status: 200 }),
      "request completed"
    )
    expect(childLog.error).not.toHaveBeenCalled()
  })

  it.each([
    ["oversized", "a".repeat(500)],
    ["unsafe characters", "bad id;drop"],
    ["empty", ""],
  ])("replaces a %s client id with a generated one", async (_name, bad) => {
    const { injected } = fakeLogger()
    const app = new Hono()
    app.use(requestLogger(injected))
    app.get("/", (c) => c.json({ requestId: c.var.requestId }))

    const res = await app.request("/", {
      headers: { "x-request-id": bad },
    })

    const echoed = res.headers.get("x-request-id") ?? ""
    expect(echoed).not.toBe(bad)
    expect(echoed).toMatch(UUID)
    expect(await res.json()).toEqual({ requestId: echoed })
  })

  it("logs exactly once in finally when downstream throws, error propagates", async () => {
    const { childLog, injected } = fakeLogger()
    const boom = new Error("downstream boom")
    const app = new Hono()
    app.use(requestLogger(injected))
    app.get("/", () => {
      throw boom
    })
    app.onError((err, c) =>
      c.json({ message: err instanceof Error ? err.message : "?" }, 500)
    )

    const res = await app.request("/", {
      headers: { "x-request-id": "req-throw" },
    })

    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ message: "downstream boom" })
    expect(res.headers.get("x-request-id")).toBe("req-throw")
    expect(childLog.info).not.toHaveBeenCalled()
    expect(childLog.error).toHaveBeenCalledOnce()
    expect(childLog.error).toHaveBeenCalledWith(
      expect.objectContaining({ status: 500, error: boom }),
      "request completed"
    )
  })

  it("logs the HTTPException status when downstream throws one", async () => {
    const { childLog, injected } = fakeLogger()
    const app = new Hono()
    app.use(requestLogger(injected))
    app.get("/", () => {
      throw new HTTPException(429, { message: "slow down" })
    })

    const res = await app.request("/")

    expect(res.status).toBe(429)
    expect(childLog.error).not.toHaveBeenCalled()
    expect(childLog.info).toHaveBeenCalledOnce()
    expect(childLog.info).toHaveBeenCalledWith(
      expect.objectContaining({ status: 429 }),
      "request completed"
    )
  })
})
