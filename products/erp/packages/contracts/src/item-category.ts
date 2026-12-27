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
