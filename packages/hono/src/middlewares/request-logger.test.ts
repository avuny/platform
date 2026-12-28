// #292 (parent #136): request-id validation, c.var.requestId, and
// completion logging in a finally path.
import { describe, expect, it, vi } from "vitest"
import { Hono } from "hono"
import { HTTPException } from "hono/http-exception"
import type { Logger } from "@avuny/logger"

import { isValidRequestId, requestLogger } from "./request-logger.js"

const UUID_V7 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

function fakeLogger() {
  const childLog = { info: vi.fn(), warn: vi.fn(), error: vi.fn() }
  const injected = { child: vi.fn(() => childLog) } as unknown as Logger
  return { childLog, injected }
}

describe("isValidRequestId", () => {
  it("accepts bounded safe ids and rejects the rest", () => {
    // Parent #136 decision 6: ^[A-Za-z0-9._-]{1,64}$
    expect(isValidRequestId("req-123")).toBe(true)
    expect(isValidRequestId("a".repeat(64))).toBe(true)
    expect(isValidRequestId("a".repeat(65))).toBe(false)
    expect(isValidRequestId("")).toBe(false)
    expect(isValidRequestId(undefined)).toBe(false)
    expect(isValidRequestId("bad id with spaces")).toBe(false)
    expect(isValidRequestId("bad\r\nx-injected: 1")).toBe(false)
    expect(isValidRequestId("caf\u00e9-id")).toBe(false)
    expect(isValidRequestId("-leading-dash")).toBe(true)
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

  it("logs the identity as identityId, not userId (#136 \u00a76)", async () => {
    const { childLog, injected } = fakeLogger()
    const app = new Hono()
    app.use(requestLogger(injected))
    app.use(async (c, next) => {
      c.set("user", { id: "identity-292" } as never)
      await next()
    })
    app.get("/", (c) => c.text("ok"))

    const res = await app.request("/")

    expect(res.status).toBe(200)
    const [fields] = childLog.info.mock.calls[0] as [
      Record<string, unknown>,
    ]
    expect(fields.identityId).toBe("identity-292")
    expect(fields).not.toHaveProperty("userId")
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
    expect(echoed).toMatch(UUID_V7)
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

    // Parent #136 decision 6: 4xx warn (429 not in the info set).
    expect(res.status).toBe(429)
    expect(childLog.error).not.toHaveBeenCalled()
    expect(childLog.info).not.toHaveBeenCalled()
    expect(childLog.warn).toHaveBeenCalledOnce()
    expect(childLog.warn).toHaveBeenCalledWith(
      expect.objectContaining({ status: 429 }),
      "request completed"
    )
  })
})

describe("completion levels + non-Error throws (#292 gate cure)", () => {
  it.each([
    [200, "info"],
    [302, "info"],
    [400, "warn"],
    [401, "info"],
    [403, "info"],
    [404, "info"],
    [422, "info"],
    [429, "warn"],
    [500, "error"],
    [503, "error"],
  ] as const)("status %i logs at %s", async (status, level) => {
    const { childLog, injected } = fakeLogger()
    const app = new Hono()
    app.use(requestLogger(injected))
    app.get("/", (c) => c.text("x", status))
    const res = await app.request("/")
    expect(res.status).toBe(status)
    expect(childLog[level]).toHaveBeenCalledOnce()
    expect(childLog[level]).toHaveBeenCalledWith(
      expect.objectContaining({ status }),
      "request completed"
    )
  })

  // A throw out of next() itself (no Hono error handling between):
  // didThrow tracking must log exactly one 500/error record even
  // when the thrown value is undefined/null/a string, and the exact
  // value must propagate.
  it.each([
    ["undefined", undefined, "undefined"],
    ["null", null, "null"],
    ["string", "boom-string", "string"],
  ] as const)("throw %s logs one 500 error record and propagates", async (_n, value, thrownType) => {
    const { childLog, injected } = fakeLogger()
    const handler = requestLogger(injected)
    const c = {
      req: { header: () => undefined, method: "GET", path: "/" },
      set: vi.fn(),
      header: vi.fn(),
      var: {},
      res: { status: 200 },
      error: undefined,
    }
    await expect(
      handler(c as never, async () => {
        throw value
      })
    ).rejects.toBe(value)
    expect(childLog.error).toHaveBeenCalledOnce()
    expect(childLog.error).toHaveBeenCalledWith(
      expect.objectContaining({ status: 500, error: { thrownType } }),
      "request completed"
    )
    expect(childLog.info).not.toHaveBeenCalled()
    expect(childLog.warn).not.toHaveBeenCalled()
  })

  it("generated ids are UUIDv7", async () => {
    const { injected } = fakeLogger()
    const app = new Hono()
    app.use(requestLogger(injected))
    app.get("/", (c) => c.json({ requestId: c.var.requestId }))
    const res = await app.request("/")
    expect(res.headers.get("x-request-id")).toMatch(UUID_V7)
  })
})

describe("thrown status spoofing (#292 delta gate F-2)", () => {
  it.each([
    ["Error with status 200", Object.assign(new Error("boom"), { status: 200 })],
    ["plain object with status 404", { status: 404, message: "nope" }],
  ])("%s escaping next() logs 500/error, not the spoofed status", async (_n, value) => {
    const { childLog, injected } = fakeLogger()
    const handler = requestLogger(injected)
    const c = {
      req: { header: () => undefined, method: "GET", path: "/" },
      set: vi.fn(),
      header: vi.fn(),
      var: {},
      res: { status: 200 },
      error: undefined,
    }
    await expect(
      handler(c as never, async () => {
        throw value
      })
    ).rejects.toBe(value)
    expect(childLog.error).toHaveBeenCalledOnce()
    expect(childLog.error).toHaveBeenCalledWith(
      expect.objectContaining({ status: 500 }),
      "request completed"
    )
    expect(childLog.info).not.toHaveBeenCalled()
    expect(childLog.warn).not.toHaveBeenCalled()
  })
})

describe("hostile Error propagation through real logger (#292 gate F-1)", () => {
  it("logging a hostile Error never masks the downstream throw", async () => {
    const { createLogger } = await import("@avuny/logger")
    const lines: string[] = []
    const realLogger = createLogger(
      { level: "info" },
      {
        write(chunk: string) {
          lines.push(chunk)
        },
      }
    )
    let invoked = false
    const hostile = new Error("downstream token=prop-secret-1")
    Object.defineProperty(hostile, "detail", {
      enumerable: true,
      get() {
        invoked = true
        throw new Error("getter boom")
      },
    })
    const handler = requestLogger(realLogger)
    const c = {
      req: { header: () => undefined, method: "GET", path: "/" },
      set: vi.fn(),
      header: vi.fn(),
      var: {},
      res: { status: 200 },
      error: undefined,
    }
    await expect(
      handler(c as never, async () => {
        throw hostile
      })
    ).rejects.toBe(hostile)
    expect(invoked).toBe(false)
    expect(lines).toHaveLength(1)
    expect(lines.join("")).not.toContain("prop-secret-1")
    expect(JSON.parse(lines[0]).status).toBe(500)
  })
})

describe("hostile thrown Proxy (#292 delta gate P2)", () => {
  it("rethrows the exact Proxy and logs one 500 completion record", async () => {
    const { createLogger } = await import("@avuny/logger")
    const lines: string[] = []
    const realLogger = createLogger(
      { level: "info" },
      {
        write(chunk: string) {
          lines.push(chunk)
        },
      }
    )
    const hostile = new Proxy(
      {},
      {
        getPrototypeOf() {
          throw new Error("trap")
        },
      }
    )
    const handler = requestLogger(realLogger)
    const c = {
      req: { header: () => undefined, method: "GET", path: "/" },
      set: vi.fn(),
      header: vi.fn(),
      var: {},
      res: { status: 200 },
      error: undefined,
    }
    await expect(
      handler(c as never, async () => {
        throw hostile
      })
    ).rejects.toBe(hostile)
    expect(lines).toHaveLength(1)
    expect(JSON.parse(lines[0]).status).toBe(500)
  })
})
