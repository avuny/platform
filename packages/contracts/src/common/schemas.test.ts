import { describe, expect, it } from "vitest"
import { EMAIL_MAX_LENGTH, IDENTIFIER_MAX_LENGTH } from "./constants.js"
import {
  EmailSchema,
  IdentifierSchema,
  OPTION_LIST_DEFAULT_LIMIT,
  OPTION_LIST_MAX_LIMIT,
  OptionDtoSchema,
  OptionListQuerySchema,
  OptionListResponseSchema,
} from "./schemas.js"

// Characterisation of the books kernel behaviour (books dev 7de9d901).
describe("IdentifierSchema / EmailSchema", () => {
  it("trims and lowercases a valid email", () => {
    expect(IdentifierSchema.parse("  User@Example.COM ")).toBe("user@example.com")
    expect(EmailSchema).toBe(IdentifierSchema)
  })
  it("rejects non-emails and over-length values", () => {
    expect(IdentifierSchema.safeParse("not-an-email").success).toBe(false)
    expect(IdentifierSchema.safeParse(`${"a".repeat(250)}@example.com`).success).toBe(false)
  })
  it("keeps the books bounds", () => {
    expect(IDENTIFIER_MAX_LENGTH).toBe(254)
    expect(EMAIL_MAX_LENGTH).toBe(254)
  })
})

describe("option list schemas", () => {
  it("defaults and coerces the limit, bounds search/cursor", () => {
    expect(OptionListQuerySchema.parse({})).toEqual({ limit: OPTION_LIST_DEFAULT_LIMIT })
    expect(OptionListQuerySchema.parse({ limit: "5" }).limit).toBe(5)
    expect(OptionListQuerySchema.safeParse({ limit: OPTION_LIST_MAX_LIMIT + 1 }).success).toBe(false)
    expect(OptionListQuerySchema.safeParse({ search: "" }).success).toBe(false)
    expect(OptionListQuerySchema.parse({ search: "  ab " }).search).toBe("ab")
  })
  it("shapes dto and response, nextCursor nullable", () => {
    expect(OptionDtoSchema.parse({ id: "1", name: "n" })).toEqual({ id: "1", name: "n" })
    expect(OptionListResponseSchema.parse({ items: [], nextCursor: null })).toEqual({ items: [], nextCursor: null })
    expect(OptionListResponseSchema.safeParse({ items: [] }).success).toBe(false)
  })
})
