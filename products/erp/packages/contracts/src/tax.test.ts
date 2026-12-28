import { describe, expect, it } from "vitest"

import {
  TAX_BEHAVIORS,
  TAX_CODE_DEFAULT_STATUS,
  TAX_CODE_KINDS,
  TAX_DEFAULT_ROUNDING_MODE,
  TAX_LINE_STATUSES,
  TAX_STATUTORY_KINDS,
  TAX_WRITABLE_LINE_STATUSES,
  TaxErrorCode,
  isTaxEffectiveRangeValid,
  taxKindRequiresSignoff,
  toTaxLineStatus,
  validateTaxComponentRate,
} from "./tax.js"

/** Characterisation against books tax contracts at e6456fd7. */
describe("tax constants", () => {
  it("keeps books behaviours, kinds and defaults", () => {
    expect(TAX_BEHAVIORS).toEqual([
      "ADDED",
      "INCLUDED",
      "WITHHELD",
      "EXEMPT",
      "ZERO_RATED",
    ])
    expect(TAX_CODE_KINDS).toEqual([
      "VAT",
      "WITHHOLDING",
      "INCOME",
      "TABLE",
      "STAMP",
      "OTHER",
    ])
    expect(TAX_DEFAULT_ROUNDING_MODE).toBe("PER_LINE")
    expect(TAX_CODE_DEFAULT_STATUS).toBe("DRAFT")
  })

  it("TAX_UNKNOWN is history-only: present, never writable", () => {
    expect(TAX_LINE_STATUSES).toContain("TAX_UNKNOWN")
    expect(TAX_WRITABLE_LINE_STATUSES).toEqual([
      "TAX_RESOLVED",
      "TAX_NOT_CONFIGURED",
    ])
    expect(TAX_WRITABLE_LINE_STATUSES).not.toContain("TAX_UNKNOWN")
  })

  it("error codes are their own i18n keys", () => {
    for (const [key, value] of Object.entries(TaxErrorCode))
      expect(value).toBe(key)
  })
})

describe("toTaxLineStatus", () => {
  it("narrows known statuses and throws on drift", () => {
    expect(toTaxLineStatus("TAX_RESOLVED")).toBe("TAX_RESOLVED")
    expect(toTaxLineStatus("TAX_UNKNOWN")).toBe("TAX_UNKNOWN")
    expect(() => toTaxLineStatus("TAX_MAYBE")).toThrow(
      "unknown tax line status: TAX_MAYBE"
    )
  })
})

describe("taxKindRequiresSignoff", () => {
  it("statutory kinds need sign-off, OTHER does not", () => {
    for (const kind of TAX_STATUTORY_KINDS)
      expect(taxKindRequiresSignoff(kind)).toBe(true)
    expect(taxKindRequiresSignoff("OTHER")).toBe(false)
  })

  it("unknown kind throws rather than failing open", () => {
    expect(() => taxKindRequiresSignoff("VATX" as never)).toThrow(
      "unknown tax code kind: VATX"
    )
  })
})

describe("validateTaxComponentRate", () => {
  it("allows the 0 and 10000 bps boundaries", () => {
    expect(validateTaxComponentRate("ADDED", 0)).toBeNull()
    expect(validateTaxComponentRate("ADDED", 10000)).toBeNull()
    expect(validateTaxComponentRate("INCLUDED", 1234)).toBeNull()
  })

  it("rejects out-of-range and non-integer rates", () => {
    expect(validateTaxComponentRate("ADDED", -1)).toBe(
      "TAX_CALC_INVALID_RATE"
    )
    expect(validateTaxComponentRate("ADDED", 10001)).toBe(
      "TAX_CALC_INVALID_RATE"
    )
    expect(validateTaxComponentRate("ADDED", 12.5)).toBe(
      "TAX_CALC_INVALID_RATE"
    )
    expect(validateTaxComponentRate("ADDED", Number.NaN)).toBe(
      "TAX_CALC_INVALID_RATE"
    )
  })

  it("exempt and zero-rated components must carry exactly 0", () => {
    expect(validateTaxComponentRate("EXEMPT", 0)).toBeNull()
    expect(validateTaxComponentRate("ZERO_RATED", 0)).toBeNull()
    expect(validateTaxComponentRate("EXEMPT", 1)).toBe(
      "TAX_CALC_INVALID_RATE"
    )
    expect(validateTaxComponentRate("ZERO_RATED", 1234)).toBe(
      "TAX_CALC_INVALID_RATE"
    )
  })
})

describe("isTaxEffectiveRangeValid", () => {
  it("open-ended and single-day ranges are valid", () => {
    expect(isTaxEffectiveRangeValid("2026-01-01", null)).toBe(true)
    expect(isTaxEffectiveRangeValid("2026-01-01", "2026-01-01")).toBe(true)
    expect(isTaxEffectiveRangeValid("2026-01-01", "2026-12-31")).toBe(true)
  })

  it("end before start and malformed dates fail closed", () => {
    expect(isTaxEffectiveRangeValid("2026-02-01", "2026-01-31")).toBe(false)
    expect(isTaxEffectiveRangeValid("2026/01/01", null)).toBe(false)
    expect(isTaxEffectiveRangeValid("2026-01-01", "soon")).toBe(false)
    expect(isTaxEffectiveRangeValid("", null)).toBe(false)
  })

  it("impossible calendar dates fail closed, leap day passes", () => {
    expect(isTaxEffectiveRangeValid("2026-13-01", null)).toBe(false)
    expect(isTaxEffectiveRangeValid("2026-02-31", null)).toBe(false)
    expect(isTaxEffectiveRangeValid("0000-00-00", null)).toBe(false)
    expect(isTaxEffectiveRangeValid("2026-04-31", null)).toBe(false)
    expect(isTaxEffectiveRangeValid("2026-01-01", "2026-02-29")).toBe(false)
    expect(isTaxEffectiveRangeValid("2028-02-29", null)).toBe(true)
    expect(isTaxEffectiveRangeValid("2028-02-29", "2028-02-29")).toBe(true)
  })
})
