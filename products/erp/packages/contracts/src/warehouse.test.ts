import { describe, expect, it } from "vitest"

import {
  WAREHOUSE_CODE_REGEX,
  WAREHOUSE_DEFAULT_LOCATION_CODE,
  WAREHOUSE_LIST_DEFAULT_PAGE_SIZE,
  WAREHOUSE_NAME_MAX_LENGTH,
  WAREHOUSE_TYPES,
  WarehouseErrorCode,
  hasWarehouseAddress,
  isReservedWarehouseCode,
  normalizeWarehouseCode,
  validateWarehouseAddress,
} from "./warehouse.js"

/** Characterisation against books warehouse contracts at 825aa272. */
describe("warehouse constants", () => {
  it("keeps books warehouse types and bounds", () => {
    expect(WAREHOUSE_TYPES).toEqual(["physical", "virtual"])
    expect(WAREHOUSE_NAME_MAX_LENGTH).toBe(120)
    expect(WAREHOUSE_LIST_DEFAULT_PAGE_SIZE).toBe(20)
    expect(WAREHOUSE_DEFAULT_LOCATION_CODE).toBe("MAIN")
  })

  it("code pattern is uppercase, separator-free", () => {
    expect(WAREHOUSE_CODE_REGEX.test("MAIN-01")).toBe(true)
    expect(WAREHOUSE_CODE_REGEX.test("main-01")).toBe(false)
    expect(WAREHOUSE_CODE_REGEX.test("A/B")).toBe(false)
    expect(WAREHOUSE_CODE_REGEX.test("-A")).toBe(false)
  })

  it("error codes are their own i18n keys", () => {
    for (const [key, value] of Object.entries(WarehouseErrorCode))
      expect(value).toBe(key)
  })
})

describe("warehouse code and address rules", () => {
  it("normalises codes to the stored form", () => {
    expect(normalizeWarehouseCode(" main-01 ")).toBe("MAIN-01")
  })

  it("reserves the system transit code in any case", () => {
    expect(isReservedWarehouseCode("TRANSIT")).toBe(true)
    expect(isReservedWarehouseCode("transit")).toBe(true)
    expect(isReservedWarehouseCode("MAIN")).toBe(false)
  })

  it("forbids an address on virtual warehouses only", () => {
    expect(hasWarehouseAddress({})).toBe(false)
    expect(hasWarehouseAddress({ city: null })).toBe(false)
    expect(hasWarehouseAddress({ city: "Cairo" })).toBe(true)
    expect(validateWarehouseAddress("virtual", { city: "Cairo" })).toBe(
      "WAREHOUSE_ADDRESS_NOT_ALLOWED"
    )
    expect(validateWarehouseAddress("virtual", {})).toBeNull()
    expect(validateWarehouseAddress("physical", { city: "Cairo" })).toBeNull()
  })
})
