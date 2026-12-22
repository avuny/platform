import { describe, expect, it } from "vitest"
import {
  apiErrorSchema,
  apiValidationErrorSchema,
  apiValidationIssueSchema,
} from "./index.js"

// Characterisation of the books kernel behaviour (books dev 7de9d901),
// written before migration so the port is proven, not assumed.
describe("apiErrorSchema", () => {
  it("accepts a failure envelope", () => {
    const value = { success: false, type: "not-found", code: "X", message: "m" }
    expect(apiErrorSchema.parse(value)).toEqual(value)
  })
  it("rejects success true and missing fields", () => {
    expect(apiErrorSchema.safeParse({ success: true, type: "t", code: "c", message: "m" }).success).toBe(false)
    expect(apiErrorSchema.safeParse({ success: false, type: "t" }).success).toBe(false)
  })
})

describe("apiValidationIssueSchema", () => {
  it("accepts string and number path segments", () => {
    const value = { path: ["items", 0, "name"], code: "too_small", message: "m" }
    expect(apiValidationIssueSchema.parse(value)).toEqual(value)
  })
  it("rejects boolean path segments", () => {
    expect(apiValidationIssueSchema.safeParse({ path: [true], code: "c", message: "m" }).success).toBe(false)
  })
})

describe("apiValidationErrorSchema", () => {
  it("pins type and code literals and embeds issues", () => {
    const value = {
      success: false,
      type: "validation",
      code: "VALIDATION_ERROR",
      message: "m",
      errors: [{ path: ["email"], code: "invalid", message: "bad" }],
    }
    expect(apiValidationErrorSchema.parse(value)).toEqual(value)
    expect(apiValidationErrorSchema.safeParse({ ...value, code: "OTHER" }).success).toBe(false)
    expect(apiValidationErrorSchema.safeParse({ ...value, type: "other" }).success).toBe(false)
    expect(apiValidationErrorSchema.safeParse({ ...value, errors: undefined }).success).toBe(false)
  })
})
