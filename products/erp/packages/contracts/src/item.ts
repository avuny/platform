/**
 * ERP item contract prep (#53), core only. Constants and types
 * measured from avuny/books `packages/contracts/src/item` at books
 * dev 5d44ef28. Deferred by name (step-1 ABANDON list, 8065173784):
 * opening stock, unit-migration preview/apply, expiry settings,
 * per-unit prices, sale options/lookup, batch/tracking error codes.
 * Divergences named in party.ts header apply here too.
 */

/**
 * How the cost of stock leaving the warehouse is calculated.
 * Append-only enum; LIFO deliberately absent (not allowed under IFRS).
 */
export const INVENTORY_VALUATION_METHODS = ["fifo", "weighted_average"] as const
export type InventoryValuationMethod =
  (typeof INVENTORY_VALUATION_METHODS)[number]
export const DEFAULT_INVENTORY_VALUATION_METHOD: InventoryValuationMethod =
  "fifo"

/** How an item holds its units, chosen at create and then locked. */
export const ITEM_UNIT_MODES = ["single", "collection"] as const
export type ItemUnitMode = (typeof ITEM_UNIT_MODES)[number]

export const ITEM_NAME_MIN_LENGTH = 1
export const ITEM_NAME_MAX_LENGTH = 200
export const ITEM_DESCRIPTION_MAX_LENGTH = 2000
export const ITEM_SKU_MIN_LENGTH = 1
export const ITEM_SKU_MAX_LENGTH = 100
export const ITEM_BARCODE_MIN_LENGTH = 1
export const ITEM_BARCODE_MAX_LENGTH = 64

export const ITEM_SEARCH_MAX_LENGTH = 100
export const ITEM_LIST_DEFAULT_PAGE_SIZE = 20
export const ITEM_LIST_MAX_PAGE_SIZE = 100

export const ITEM_AUDIT_EVENTS = {
  CREATED: "item.created",
  UPDATED: "item.updated",
  DELETED: "item.deleted",
} as const
export type ItemAuditEvent =
  (typeof ITEM_AUDIT_EVENTS)[keyof typeof ITEM_AUDIT_EVENTS]

/** Core subset only; deferred-surface codes named in the header. */
export const ItemErrorCode = {
  ITEM_NOT_FOUND: "ITEM_NOT_FOUND",
  ITEM_FORBIDDEN: "ITEM_FORBIDDEN",
  ITEM_NAME_TAKEN: "ITEM_NAME_TAKEN",
  ITEM_SKU_EXISTS: "ITEM_SKU_EXISTS",
  ITEM_BARCODE_EXISTS: "ITEM_BARCODE_EXISTS",
  ITEM_CATEGORY_INVALID: "ITEM_CATEGORY_INVALID",
  ITEM_TAX_CLASS_INVALID: "ITEM_TAX_CLASS_INVALID",
  ITEM_UNIT_INVALID: "ITEM_UNIT_INVALID",
  ITEM_UNIT_COLLECTION_INVALID: "ITEM_UNIT_COLLECTION_INVALID",
  ITEM_LOCKED_FIELD: "ITEM_LOCKED_FIELD",
  ITEM_UNIT_MODE_LOCKED: "ITEM_UNIT_MODE_LOCKED",
  ITEM_BASE_UNIT_LOCKED: "ITEM_BASE_UNIT_LOCKED",
  ITEM_HAS_HISTORY: "ITEM_HAS_HISTORY",
} as const
export type ItemErrorCode = (typeof ItemErrorCode)[keyof typeof ItemErrorCode]

export interface CreateItemInput {
  name: string
  description?: string | null
  sku?: string | null
  barcode?: string | null
  categoryId?: string | null
  unitMode: ItemUnitMode
  /** Base unit for "single"; collection reference for "collection". */
  baseUnitId?: string | null
  unitCollectionId?: string | null
  valuationMethod?: InventoryValuationMethod
}

export interface UpdateItemInput {
  name?: string
  description?: string | null
  sku?: string | null
  barcode?: string | null
  categoryId?: string | null
  isActive?: boolean
}

export interface ItemDto {
  id: string
  orgId: string
  name: string
  description: string | null
  sku: string | null
  barcode: string | null
  categoryId: string | null
  unitMode: ItemUnitMode
  baseUnitId: string | null
  unitCollectionId: string | null
  valuationMethod: InventoryValuationMethod
  isActive: boolean
  createdAt: string
  updatedAt: string
}

export type ItemListItemDto = ItemDto

export interface ItemListQuery {
  page?: number
  pageSize?: number
  search?: string
  categoryId?: string
  isActive?: "true" | "false"
}

export interface ItemListResponse {
  items: ItemListItemDto[]
  page: number
  pageSize: number
  total: number
}
