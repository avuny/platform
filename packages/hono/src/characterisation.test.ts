// Characterisation tests for the @avuny/hono migration (issue #18).
// Pins books behaviour of the kept, externally used surface that books'
// own handle-result.spec.ts does not cover. Written on the prep branch
// before the package exists; first run is on the migration branch once
// @avuny/utils, @avuny/logger, @avuny/i18n and @avuny/contracts/errors
// have landed. Behaviour must not change to make these pass — a failure
// here is a named divergence for the PR, not a test edit.
import { describe, expect, it, vi } from "vitest"
import { Hono } from "hono"

import {
  getRequestLocale,
  requestLogger,
  resolveRequestLanguageMiddleware,
  validationErrorResponse,
  type RequestLanguageEnv,
} from "./index.js"

vi.mock("@avuny/logger", () => {
  const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() }
  return { logger: { ...log, child: vi.fn(() => log) } }
})

describe("getRequestLocale / resolveRequestLanguageMiddleware", () => {
  it("returns the default locale outside a request", () => {
    expect(getRequestLocale()).toBe("en")
  })

  it("exposes the Accept-Language locale inside the request and on the context", async () => {
    const app = new Hono<RequestLanguageEnv>()
    app.use(resolveRequestLanguageMiddleware)
    app.get("/", (c) =>
      c.json({ fromStorage: getRequestLocale(), fromContext: c.get("locale") })
    )

    const res = await app.request("/", {
      headers: { "accept-language": "ar-EG,ar;q=0.9,en;q=0.8" },
    })

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ fromStorage: "ar", fromContext: "ar" })
    // The AsyncLocalStorage scope ends with the request.
    expect(getRequestLocale()).toBe("en")
  })

  it("falls back to the default locale for an unsupported language", async () => {
    const app = new Hono()
    app.use(resolveRequestLanguageMiddleware)
    app.get("/", (c) => c.json({ locale: getRequestLocale() }))

    const res = await app.request("/", {
      headers: { "accept-language": "fr-FR,fr;q=0.9" },
    })

    expect(await res.json()).toEqual({ locale: "en" })
  })
})

describe("requestLogger", () => {
  it("echoes an incoming x-request-id on the response", async () => {
    const app = new Hono()
    app.use(requestLogger())
    app.get("/", (c) => c.text("ok"))

    const res = await app.request("/", {
      headers: { "x-request-id": "req-123" },
    })

    expect(res.status).toBe(200)
    expect(res.headers.get("x-request-id")).toBe("req-123")
  })

  it("generates an x-request-id when the request carries none", async () => {
    const app = new Hono()
    app.use(requestLogger())
    app.get("/", (c) => c.text("ok"))

    const res = await app.request("/")

    expect(res.headers.get("x-request-id")).toBeTruthy()
  })
})

describe("validationErrorResponse", () => {
  it("declares exactly the 422 validation response", () => {
    expect(Object.keys(validationErrorResponse)).toEqual(["422"])
    const response422 = validationErrorResponse[422]
    if (!response422 || "$ref" in response422) {
      throw new Error("422 must be a response config, not a reference")
    }
    expect(response422.description).toBe("Validation error")
    const media = response422.content?.["application/json"]
    if (!media || "$ref" in media) {
      throw new Error("422 JSON content must carry a schema, not a reference")
    }
    expect(media.schema).toBeDefined()
  })
})
