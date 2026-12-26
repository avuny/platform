import { describe, expect, it } from "vitest"

import {
  QUANTITY_PRECISION,
  QUANTITY_SCALE,
  UNIT_LIST_DEFAULT_PAGE_SIZE,
  UNIT_NAME_MAX_LENGTH,
  UNIT_QUANTITY_PATTERN,
  UNIT_SYMBOL_MAX_LENGTH,
  UNIT_TYPES,
  UnitErrorCode,
} from "./unit.js"

/** Characterisation against books unit contracts at 5d44ef28. */
describe("unit constants", () => {
  it("keeps books unit types and bounds", () => {
    expect(UNIT_TYPES).toEqual(["count", "weight", "length", "area", "volume"])
    expect(UNIT_NAME_MAX_LENGTH).toBe(60)
    expect(UNIT_SYMBOL_MAX_LENGTH).toBe(16)
    expect(UNIT_LIST_DEFAULT_PAGE_SIZE).toBe(50)
  })

  it("quantity pattern fits numeric(18, 6) exactly", () => {
    expect(QUANTITY_PRECISION).toBe(18)
    expect(QUANTITY_SCALE).toBe(6)
    expect(UNIT_QUANTITY_PATTERN.test("1")).toBe(true)
    expect(UNIT_QUANTITY_PATTERN.test("123456789012.123456")).toBe(true)
    expect(UNIT_QUANTITY_PATTERN.test("1234567890123")).toBe(false)
    expect(UNIT_QUANTITY_PATTERN.test("1.1234567")).toBe(false)
    expect(UNIT_QUANTITY_PATTERN.test("-1")).toBe(false)
    expect(UNIT_QUANTITY_PATTERN.test("1.")).toBe(false)
  })

  it("error codes are their own i18n keys", () => {
    for (const [key, value] of Object.entries(UnitErrorCode))
      expect(value).toBe(key)
  })
})
