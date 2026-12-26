import { describe, expect, it } from "vitest"

import {
  ITEM_CATEGORY_LIST_DEFAULT_PAGE_SIZE,
  ITEM_CATEGORY_MAX_DEPTH,
  ITEM_CATEGORY_NAME_MAX_LENGTH,
  ItemCategoryErrorCode,
} from "./item-category.js"

/** Characterisation against books item-category contracts at 5d44ef28. */
describe("item-category constants", () => {
  it("keeps books bounds and depth cap", () => {
    expect(ITEM_CATEGORY_NAME_MAX_LENGTH).toBe(100)
    expect(ITEM_CATEGORY_MAX_DEPTH).toBe(8)
    expect(ITEM_CATEGORY_LIST_DEFAULT_PAGE_SIZE).toBe(20)
  })

  it("error codes are their own i18n keys", () => {
    for (const [key, value] of Object.entries(ItemCategoryErrorCode))
      expect(value).toBe(key)
  })
})
