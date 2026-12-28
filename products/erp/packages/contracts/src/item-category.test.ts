import { describe, expect, it } from "vitest"

import {
  checkItemCategoryReparent,
  ITEM_CATEGORY_LIST_DEFAULT_PAGE_SIZE,
  ITEM_CATEGORY_MAX_DEPTH,
  ITEM_CATEGORY_NAME_MAX_LENGTH,
  ItemCategoryErrorCode,
  type ItemCategoryTreeShape,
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

/** a -> b -> c chain, plus unrelated root x -> y. */
const tree: ItemCategoryTreeShape[] = [
  { id: "a", parentId: null },
  { id: "b", parentId: "a" },
  { id: "c", parentId: "b" },
  { id: "x", parentId: null },
  { id: "y", parentId: "x" },
]

/** Chain of `length` nodes: n1 (root) -> n2 -> ... -> n<length>. */
const chain = (length: number): ItemCategoryTreeShape[] =>
  Array.from({ length }, (_, i) => ({
    id: `n${i + 1}`,
    parentId: i === 0 ? null : `n${i}`,
  }))

describe("checkItemCategoryReparent (#298)", () => {
  it("rejects reparenting a category under itself", () => {
    expect(checkItemCategoryReparent(tree, "b", "b")).toEqual({
      ok: false,
      code: ItemCategoryErrorCode.ITEM_CATEGORY_CYCLE,
    })
  })

  it("rejects reparenting under a descendant, near or far", () => {
    expect(checkItemCategoryReparent(tree, "a", "b")).toEqual({
      ok: false,
      code: ItemCategoryErrorCode.ITEM_CATEGORY_CYCLE,
    })
    expect(checkItemCategoryReparent(tree, "a", "c")).toEqual({
      ok: false,
      code: ItemCategoryErrorCode.ITEM_CATEGORY_CYCLE,
    })
  })

  it("rejects an unknown category and an unknown parent by their own codes", () => {
    expect(checkItemCategoryReparent(tree, "nope", "x")).toEqual({
      ok: false,
      code: ItemCategoryErrorCode.ITEM_CATEGORY_NOT_FOUND,
    })
    expect(checkItemCategoryReparent(tree, "b", "nope")).toEqual({
      ok: false,
      code: ItemCategoryErrorCode.ITEM_CATEGORY_PARENT_NOT_FOUND,
    })
  })

  it("allows legal moves: to root, under an unrelated branch, sibling-level", () => {
    expect(checkItemCategoryReparent(tree, "c", null)).toEqual({ ok: true })
    expect(checkItemCategoryReparent(tree, "b", "y")).toEqual({ ok: true })
    expect(checkItemCategoryReparent(tree, "c", "x")).toEqual({ ok: true })
    // Moving to the parent it already has is a legal no-op.
    expect(checkItemCategoryReparent(tree, "b", "a")).toEqual({ ok: true })
  })

  it("counts the whole subtree against the depth cap, boundary allowed", () => {
    // Subtree a->b->c has height 3. Under a depth-5 parent the deepest
    // node lands at depth 8 = cap: allowed. Depth-6 parent: rejected.
    const deep = [...chain(6), ...tree]
    expect(checkItemCategoryReparent(deep, "a", "n5")).toEqual({ ok: true })
    expect(checkItemCategoryReparent(deep, "a", "n6")).toEqual({
      ok: false,
      code: ItemCategoryErrorCode.ITEM_CATEGORY_MAX_DEPTH_EXCEEDED,
    })
    // A leaf under a depth-8 parent would land at depth 9.
    const capped = [...chain(ITEM_CATEGORY_MAX_DEPTH), ...tree]
    expect(checkItemCategoryReparent(capped, "c", "n8")).toEqual({
      ok: false,
      code: ItemCategoryErrorCode.ITEM_CATEGORY_MAX_DEPTH_EXCEEDED,
    })
    expect(checkItemCategoryReparent(capped, "c", "n7")).toEqual({
      ok: true,
    })
  })

  it("does not loop on a pre-existing cycle; it names the cycle code", () => {
    const cyclic: ItemCategoryTreeShape[] = [
      { id: "p", parentId: "q" },
      { id: "q", parentId: "p" },
      { id: "r", parentId: null },
    ]
    // Cycle on the new parent's ancestry.
    expect(checkItemCategoryReparent(cyclic, "r", "p")).toEqual({
      ok: false,
      code: ItemCategoryErrorCode.ITEM_CATEGORY_CYCLE,
    })
    // Cycle inside the moved subtree.
    expect(checkItemCategoryReparent(cyclic, "p", "r")).toEqual({
      ok: false,
      code: ItemCategoryErrorCode.ITEM_CATEGORY_CYCLE,
    })
  })

  it("names a dangling parent reference on the ancestry", () => {
    const dangling: ItemCategoryTreeShape[] = [
      { id: "a", parentId: null },
      { id: "b", parentId: "ghost" },
    ]
    expect(checkItemCategoryReparent(dangling, "a", "b")).toEqual({
      ok: false,
      code: ItemCategoryErrorCode.ITEM_CATEGORY_PARENT_NOT_FOUND,
    })
  })
})
