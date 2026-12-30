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

describe("createOnError answers a JSON 500 whatever was thrown", () => {
  // Hono 4 routes only `instanceof Error` to onError (hono-base.js:258); a
  // thrown primitive is rethrown past it. The handler is still written to
  // answer one, because the day Hono forwards it - or a composition root calls
  // the handler directly - the alternative is a throw inside the error path.
  // So these cases call the handler the way a caller would.
  const fakeContext = (logger: unknown) =>
    ({
      req: { method: "GET", path: "/" },
      var: { logger },
      json: (body: unknown, status: number) => ({ body, status }),
    }) as never

  const cases: Array<[string, unknown]> = [
    ["null", null],
    ["undefined", undefined],
    ["a string", "boom"],
    ["a number", 42],
    ["a symbol", Symbol("boom")],
  ]

  for (const [label, thrown] of cases) {
    it(`answers the JSON 500 for a throw of ${label}`, () => {
      const logger = fakeLogger()
      const res = createOnError()(thrown as never, fakeContext(logger)) as unknown as {
        body: Record<string, unknown>
        status: number
      }
      expect(res.status).toBe(500)
      expect(res.body).toMatchObject({ success: false, code: "SERVER_ERROR", requestId: null })
    })
  }

  it("answers the JSON 500 for a hostile proxy that throws on every read", async () => {
    const app = new Hono()
    app.use(requestLogger(fakeLogger()))
    app.get("/", () => {
      throw new Proxy(
        {},
        {
          get() {
            throw new Error("trap boom")
          },
          getPrototypeOf() {
            throw new Error("trap boom")
          },
        },
      )
    })
    app.onError(createOnError())
    const res = await app.request("/", { headers: { "x-request-id": "req-proxy" } })
    expect(res.status).toBe(500)
    expect(await res.json()).toMatchObject({ code: "SERVER_ERROR", requestId: "req-proxy" })
  })
})

describe("the logged description is shape-bounded, never free text", () => {
  // What this proves and what it does not: a name or code carrying a newline or
  // a space - the shapes that break a log line or smuggle a blob in - is
  // dropped. It cannot tell a secret from a legitimate code, and does not
  // claim to; what is never logged at all is the exception message, which is
  // where free text actually lives.
  const capture = () => {
    const calls: unknown[][] = []
    const logger = {
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn((...args: unknown[]) => {
        calls.push(args)
      }),
      child: () => logger,
    } as never
    return { calls, logger }
  }

  it("drops a name and a code that are not identifier-shaped", async () => {
    const { calls, logger } = capture()
    const secret = "sk-live-9f3a-secret"
    const app = new Hono()
    app.use(requestLogger(logger))
    app.get("/", () => {
      const err = new Error("boom")
      err.name = `Evil ${secret}`
      Object.assign(err, { code: `CODE ${secret}` })
      throw err
    })
    app.onError(createOnError())
    const res = await app.request("/")
    expect(res.status).toBe(500)
    const handlerRecord = JSON.stringify(calls.filter((args) => args[1] === "request failed"))
    expect(handlerRecord).not.toContain(secret)
    expect(handlerRecord).toContain("Unclassified")
  })

  it("keeps a real error name and code", async () => {
    const { calls, logger } = capture()
    const app = new Hono()
    app.use(requestLogger(logger))
    app.get("/", () => {
      const err = new TypeError("boom")
      Object.assign(err, { code: "E_PROVIDER_DOWN" })
      throw err
    })
    app.onError(createOnError())
    const res = await app.request("/")
    expect(res.status).toBe(500)
    const handlerRecord = JSON.stringify(calls.filter((args) => args[1] === "request failed"))
    expect(handlerRecord).toContain("TypeError")
    expect(handlerRecord).toContain("E_PROVIDER_DOWN")
  })
})

describe("the logged call frames are bounded and redacted (#322)", () => {
  // The stack is untrusted: a thrown object can carry any string there, so a
  // frame is where free text can still reach the log line after the message
  // stopped being logged. Three bounds stand between the two: at most ten
  // frames, at most 200 characters each, and the logger's own text scrub.
  const capture = () => {
    const calls: unknown[][] = []
    const logger = {
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn((...args: unknown[]) => {
        calls.push(args)
      }),
      child: () => logger,
    } as never
    return { calls, logger }
  }

  /** The record the handler itself logged, as the sink received it. */
  const handlerRecord = (calls: unknown[][]): Array<Record<string, Record<string, unknown>>> =>
    calls
      .filter((args) => args[1] === "request failed")
      .map((args) => args[0] as Record<string, Record<string, unknown>>)

  const throwWithStack = (stack: string): never => {
    const err = new Error("boom")
    err.stack = stack
    throw err
  }

  const loggedStack = (calls: unknown[][]): string => {
    const [record] = handlerRecord(calls)
    return typeof record.error.stack === "string" ? record.error.stack : ""
  }

  it("keeps the first ten frames and drops the rest", async () => {
    const { calls, logger } = capture()
    const frames = Array.from(
      { length: 50 },
      (_, i) => `    at frame${String(i).padStart(2, "0")} (/app/src/f${i}.ts:1:1)`,
    )
    const app = new Hono()
    app.use(requestLogger(logger))
    app.get("/", () => throwWithStack(["Error: boom", ...frames].join("\n")))
    app.onError(createOnError())
    const res = await app.request("/")
    expect(res.status).toBe(500)
    const stack = loggedStack(calls)
    expect(stack.split("\n")).toHaveLength(10)
    // The throw site survives, and the frames past the bound do not.
    expect(stack).toContain("frame00")
    expect(stack).toContain("frame09")
    expect(stack).not.toContain("frame10")
    expect(stack).not.toContain("frame49")
  })

  it("never logs a credential-shaped value that a frame carries", async () => {
    const { calls, logger } = capture()
    const secret = "otp-482913-super-secret"
    const app = new Hono()
    app.use(requestLogger(logger))
    app.get("/", () =>
      throwWithStack(
        [
          "Error: boom",
          `    at provider(token=${secret}) (/app/src/routes/otp.ts:41:9)`,
        ].join("\n"),
      ),
    )
    app.onError(createOnError())
    const res = await app.request("/")
    expect(res.status).toBe(500)
    const stack = loggedStack(calls)
    expect(stack).not.toContain(secret)
    // The frame still says where it happened: the scrub censors the value, not
    // the diagnosis.
    expect(stack).toContain("/app/src/routes/otp.ts:41:9")
  })

  it("never logs a recipient or a token shape that a frame carries", async () => {
    const { calls, logger } = capture()
    const jwt =
      "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U"
    const app = new Hono()
    app.use(requestLogger(logger))
    app.get("/", () =>
      throwWithStack(
        [
          "Error: boom",
          "    at mailer (/app/src/mail.ts:12:5) ops@avuny.dev",
          `    at verify (${jwt}) (/app/src/auth/verify.ts:88:3)`,
        ].join("\n"),
      ),
    )
    app.onError(createOnError())
    const res = await app.request("/")
    expect(res.status).toBe(500)
    const stack = loggedStack(calls)
    expect(stack).not.toContain("ops@avuny.dev")
    expect(stack).not.toContain(jwt)
    expect(stack).toContain("/app/src/auth/verify.ts:88:3")
  })

  it("bounds one frame's length instead of logging a chosen path whole", async () => {
    const { calls, logger } = capture()
    const longPath = `/app/src/${"a".repeat(5000)}.ts:1:1`
    const app = new Hono()
    app.use(requestLogger(logger))
    app.get("/", () => throwWithStack(["Error: boom", `    at ${longPath}`].join("\n")))
    app.onError(createOnError())
    const res = await app.request("/")
    expect(res.status).toBe(500)
    const stack = loggedStack(calls)
    const [frame] = stack.split("\n")
    expect(frame.length).toBeLessThanOrEqual(200 + "[truncated]".length)
    expect(frame).toContain("[truncated]")
    expect(stack).not.toContain("a".repeat(1000))
  })

  it("omits the stack field when a stack carries no frame", async () => {
    const { calls, logger } = capture()
    const app = new Hono()
    app.use(requestLogger(logger))
    app.get("/", () => throwWithStack("Error: boom"))
    app.onError(createOnError())
    const res = await app.request("/")
    expect(res.status).toBe(500)
    const [record] = handlerRecord(calls)
    expect(record.error).not.toHaveProperty("stack")
  })
})

describe("the 500 path records two lines, not one", () => {
  it("logs the app-level failure and the middleware completion through one logger", async () => {
    const calls: unknown[][] = []
    const logger = {
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn((...args: unknown[]) => {
        calls.push(args)
      }),
      child: () => logger,
    } as never
    const app = new Hono()
    app.use(requestLogger(logger))
    app.get("/", () => {
      throw new Error("boom")
    })
    app.onError(createOnError())
    const res = await app.request("/")
    expect(res.status).toBe(500)
    // Two records by design: "request failed" from the handler, and the
    // middleware's completion line for the same request. The README says two;
    // this is the assertion that keeps that sentence true.
    expect(calls).toHaveLength(2)
    const messages = calls.map((args) => args[1])
    expect(messages).toContain("request failed")
    expect(messages).toContain("request completed")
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
