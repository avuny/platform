import { describe, expect, it } from "vitest"

import {
  DEFAULT_INVENTORY_VALUATION_METHOD,
  INVENTORY_VALUATION_METHODS,
  ITEM_LIST_DEFAULT_PAGE_SIZE,
  ITEM_NAME_MAX_LENGTH,
  ITEM_UNIT_MODES,
  ItemErrorCode,
} from "./item.js"

/** Characterisation against books item contracts at 5d44ef28 (core). */
describe("item constants", () => {
  it("valuation methods are append-only fifo/weighted_average, no LIFO", () => {
    expect(INVENTORY_VALUATION_METHODS).toEqual(["fifo", "weighted_average"])
    expect(DEFAULT_INVENTORY_VALUATION_METHOD).toBe("fifo")
  })

  it("keeps books unit modes and bounds", () => {
    expect(ITEM_UNIT_MODES).toEqual(["single", "collection"])
    expect(ITEM_NAME_MAX_LENGTH).toBe(200)
    expect(ITEM_LIST_DEFAULT_PAGE_SIZE).toBe(20)
  })

  it("error codes are their own i18n keys", () => {
    for (const [key, value] of Object.entries(ItemErrorCode))
      expect(value).toBe(key)
  })
})
