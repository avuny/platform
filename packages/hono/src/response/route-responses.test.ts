import { describe, expect, it } from "vitest"
import { z } from "@avuny/zod"
import { honoPath, jsonError, jsonOk } from "./route-responses.js"
import { successEnvelope } from "./envelope.js"

describe("jsonOk", () => {
  it("declares a success response and wraps the schema through successEnvelope", () => {
    const schema = z.object({ revoked: z.number().int() })
    const response = jsonOk("Changed; other sessions revoked", schema)
    expect(response.description).toBe("Changed; other sessions revoked")
    // Identity today (P-1 parked): the declaration's schema is the one passed,
    // routed through the envelope switch so a ruling changes it in one place.
    expect(response.content["application/json"].schema).toBe(successEnvelope(schema))
    expect(response.content["application/json"].schema.safeParse({ revoked: 2 }).success).toBe(true)
  })
})

describe("jsonError", () => {
  it("narrows the code enum to exactly the codes passed", () => {
    const response = jsonError("Weak password", ["WEAK_PASSWORD"])
    const schema = response.content["application/json"].schema
    const body = (code: string) => ({ type: "domain", success: false, code, message: "m" })
    expect(schema.safeParse(body("WEAK_PASSWORD")).success).toBe(true)
    // A code that belongs to another status must not be accepted here.
    expect(schema.safeParse(body("TOO_MANY_ATTEMPTS")).success).toBe(false)
  })

  it("accepts several codes for one status", () => {
    const schema = jsonError("Current password wrong, or origin not allowed", [
      "INVALID_CURRENT_PASSWORD",
      "INVALID_CREDENTIALS",
    ]).content["application/json"].schema
    const body = (code: string) => ({ type: "domain", success: false, code, message: "m" })
    expect(schema.safeParse(body("INVALID_CURRENT_PASSWORD")).success).toBe(true)
    expect(schema.safeParse(body("INVALID_CREDENTIALS")).success).toBe(true)
    expect(schema.safeParse(body("WEAK_PASSWORD")).success).toBe(false)
  })
})

describe("honoPath", () => {
  it("turns an OpenAPI template into a Hono path", () => {
    expect(honoPath("/auth/sessions/{sessionId}")).toBe("/auth/sessions/:sessionId")
    expect(honoPath("/auth/sessions")).toBe("/auth/sessions")
  })
})
