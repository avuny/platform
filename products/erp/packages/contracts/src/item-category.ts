/**
 * ERP item-category contract prep (#53). Constants and types
 * measured from avuny/books `packages/contracts/src/item-category`
 * at books dev 5d44ef28. Divergences named in party.ts header apply
 * here too. `taxClassId` is a forward reference only: the tax slice
 * is not claimed by this prep.
 */

export const ITEM_CATEGORY_NAME_MIN_LENGTH = 1
export const ITEM_CATEGORY_NAME_MAX_LENGTH = 100
export const ITEM_CATEGORY_DESCRIPTION_MAX_LENGTH = 500
/** Deepest allowed nesting (root = depth 1). Service-enforced. */
export const ITEM_CATEGORY_MAX_DEPTH = 8

export const ITEM_CATEGORY_SEARCH_MAX_LENGTH = 100
export const ITEM_CATEGORY_LIST_DEFAULT_PAGE_SIZE = 20
export const ITEM_CATEGORY_LIST_MAX_PAGE_SIZE = 100

export const ITEM_CATEGORY_AUDIT_EVENTS = {
  CREATED: "item_category.created",
  UPDATED: "item_category.updated",
  DELETED: "item_category.deleted",
} as const
export type ItemCategoryAuditEvent =
  (typeof ITEM_CATEGORY_AUDIT_EVENTS)[keyof typeof ITEM_CATEGORY_AUDIT_EVENTS]

export const ItemCategoryErrorCode = {
  ITEM_CATEGORY_NOT_FOUND: "ITEM_CATEGORY_NOT_FOUND",
  ITEM_CATEGORY_TAX_CLASS_INVALID: "ITEM_CATEGORY_TAX_CLASS_INVALID",
  ITEM_CATEGORY_FORBIDDEN: "ITEM_CATEGORY_FORBIDDEN",
  ITEM_CATEGORY_PARENT_NOT_FOUND: "ITEM_CATEGORY_PARENT_NOT_FOUND",
  ITEM_CATEGORY_NAME_TAKEN: "ITEM_CATEGORY_NAME_TAKEN",
  ITEM_CATEGORY_CYCLE: "ITEM_CATEGORY_CYCLE",
  ITEM_CATEGORY_MAX_DEPTH_EXCEEDED: "ITEM_CATEGORY_MAX_DEPTH_EXCEEDED",
  ITEM_CATEGORY_IN_USE: "ITEM_CATEGORY_IN_USE",
} as const
export type ItemCategoryErrorCode =
  (typeof ItemCategoryErrorCode)[keyof typeof ItemCategoryErrorCode]

export interface CreateItemCategoryInput {
  name: string
  description?: string | null
  /** Omit or null for a top-level category. */
  parentId?: string | null
  taxClassId?: string | null
}

export interface UpdateItemCategoryInput {
  name?: string
  description?: string | null
  /** Null moves the category to the top level. */
  parentId?: string | null
  /** Null clears the category's tax class. */
  taxClassId?: string | null
  isActive?: boolean
}

export interface ItemCategoryDto {
  id: string
  orgId: string
  parentId: string | null
  taxClassId: string | null
  name: string
  description: string | null
  isActive: boolean
  childCount: number
  itemCount: number
  createdAt: string
  updatedAt: string
}

export type ItemCategoryListItemDto = ItemCategoryDto

/** One row of the whole tree; the client nests by parentId. */
export interface ItemCategoryTreeNode {
  id: string
  parentId: string | null
  name: string
  isActive: boolean
}

export interface ItemCategoryTreeResponse {
  nodes: ItemCategoryTreeNode[]
}

export interface ItemCategoryListQuery {
  page?: number
  pageSize?: number
  search?: string
  /** "root" for top level, otherwise a category id. */
  parentId?: "root" | (string & {})
  isActive?: "true" | "false"
}

export interface ItemCategoryListResponse {
  items: ItemCategoryListItemDto[]
  page: number
  pageSize: number
  total: number
}

/** Minimal tree shape the reparent guard needs; extra fields are ignored. */
export interface ItemCategoryTreeShape {
  id: string
  parentId: string | null
}

export type ItemCategoryReparentResult =
  | { ok: true }
  | {
      ok: false
      code:
        | typeof ItemCategoryErrorCode.ITEM_CATEGORY_NOT_FOUND
        | typeof ItemCategoryErrorCode.ITEM_CATEGORY_PARENT_NOT_FOUND
        | typeof ItemCategoryErrorCode.ITEM_CATEGORY_CYCLE
        | typeof ItemCategoryErrorCode.ITEM_CATEGORY_MAX_DEPTH_EXCEEDED
    }

/**
 * Pure reparent guard (#298, parent #53): may `categoryId` move under
 * `newParentId` (null = top level) in the supplied tree? Codes only —
 * the caller maps the code to its own error/i18n surface.
 *
 * Order of checks: unknown category, unknown parent, cycle
 * (self or descendant), then max depth. Depth counts the whole moved
 * subtree: depth(newParent) + height(category) must stay within
 * ITEM_CATEGORY_MAX_DEPTH (root = depth 1, leaf = height 1); exactly
 * the cap is allowed. A malformed supplied tree — a pre-existing
 * cycle anywhere on the new parent's ancestry or inside the moved
 * subtree — returns ITEM_CATEGORY_CYCLE instead of looping; a dangling
 * parent reference on that ancestry returns
 * ITEM_CATEGORY_PARENT_NOT_FOUND. Duplicate ids: the first row wins.
 */
export function checkItemCategoryReparent(
  nodes: readonly ItemCategoryTreeShape[],
  categoryId: string,
  newParentId: string | null,
): ItemCategoryReparentResult {
  const byId = new Map<string, ItemCategoryTreeShape>()
  for (const node of nodes) if (!byId.has(node.id)) byId.set(node.id, node)

  if (!byId.has(categoryId))
    return { ok: false, code: ItemCategoryErrorCode.ITEM_CATEGORY_NOT_FOUND }
  if (newParentId !== null && !byId.has(newParentId))
    return {
      ok: false,
      code: ItemCategoryErrorCode.ITEM_CATEGORY_PARENT_NOT_FOUND,
    }

  // Walk the new parent's ancestry: reaching the category means the
  // move closes a cycle; revisiting any node means the supplied tree
  // already has one. Either way the answer is the cycle code.
  let parentDepth = 0
  let cursor: string | null = newParentId
  const ancestry = new Set<string>()
  while (cursor !== null) {
    if (cursor === categoryId || ancestry.has(cursor))
      return { ok: false, code: ItemCategoryErrorCode.ITEM_CATEGORY_CYCLE }
    ancestry.add(cursor)
    parentDepth += 1
    const parent: string | null = byId.get(cursor)?.parentId ?? null
    if (parent !== null && !byId.has(parent))
      return {
        ok: false,
        code: ItemCategoryErrorCode.ITEM_CATEGORY_PARENT_NOT_FOUND,
      }
    cursor = parent
  }

  // Height of the moved subtree, cycle-safe: a node reachable twice
  // through different paths is fine (shared descendant in a malformed
  // multi-parent listing), a node on its own path is a cycle.
  const children = new Map<string, string[]>()
  for (const node of byId.values()) {
    if (node.parentId === null) continue
    const siblings = children.get(node.parentId)
    if (siblings) siblings.push(node.id)
    else children.set(node.parentId, [node.id])
  }
  const height = (id: string, path: Set<string>): number | null => {
    if (path.has(id)) return null
    path.add(id)
    let tallest = 0
    for (const child of children.get(id) ?? []) {
      const childHeight = height(child, path)
      if (childHeight === null) return null
      if (childHeight > tallest) tallest = childHeight
    }
    path.delete(id)
    return tallest + 1
  }
  const subtreeHeight = height(categoryId, new Set())
  if (subtreeHeight === null)
    return { ok: false, code: ItemCategoryErrorCode.ITEM_CATEGORY_CYCLE }

  if (parentDepth + subtreeHeight > ITEM_CATEGORY_MAX_DEPTH)
    return {
      ok: false,
      code: ItemCategoryErrorCode.ITEM_CATEGORY_MAX_DEPTH_EXCEEDED,
    }
  return { ok: true }
}
