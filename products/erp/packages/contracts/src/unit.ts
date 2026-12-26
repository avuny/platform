/**
 * ERP unit contract prep (#53). Constants and types measured from
 * avuny/books `packages/contracts/src/unit` at books dev 5d44ef28.
 * Divergences named in party.ts header apply here too: no schema
 * runtime, i18n keys only, audit vocabulary without a sink claim,
 * one URL list shape. System unit/conversion seed definitions stay
 * data for a later seed slice (D-0007), not code paths here;
 * unit-collection/conversion are slice-2 candidates, named not
 * drafted. `orgId` is nullable on the DTO: system units have none.
 */

export const UNIT_TYPES = ["count", "weight", "length", "area", "volume"] as const
export type UnitType = (typeof UNIT_TYPES)[number]

export const UNIT_NAME_MIN_LENGTH = 1
export const UNIT_NAME_MAX_LENGTH = 60
export const UNIT_SYMBOL_MIN_LENGTH = 1
export const UNIT_SYMBOL_MAX_LENGTH = 16

export const UNIT_SEARCH_MAX_LENGTH = 100
export const UNIT_LIST_DEFAULT_PAGE_SIZE = 50
export const UNIT_LIST_MAX_PAGE_SIZE = 100

/** Numeric storage for stock quantities: numeric(18, 6), in base unit. */
export const QUANTITY_PRECISION = 18
export const QUANTITY_SCALE = 6

/** Decimal string that fits numeric(18, 6): 12 integer, 6 fraction digits. */
export const UNIT_QUANTITY_PATTERN = new RegExp(
  `^\\d{1,${QUANTITY_PRECISION - QUANTITY_SCALE}}(\\.\\d{1,${QUANTITY_SCALE}})?$`
)

export const UNIT_AUDIT_EVENTS = {
  UNIT_CREATED: "unit.created",
  UNIT_UPDATED: "unit.updated",
  UNIT_DEACTIVATED: "unit.deactivated",
  UNIT_DELETED: "unit.deleted",
} as const
export type UnitAuditEvent =
  (typeof UNIT_AUDIT_EVENTS)[keyof typeof UNIT_AUDIT_EVENTS]

export const UnitErrorCode = {
  UNIT_NOT_FOUND: "UNIT_NOT_FOUND",
  UNIT_FORBIDDEN: "UNIT_FORBIDDEN",
  UNIT_NAME_TAKEN: "UNIT_NAME_TAKEN",
  UNIT_SYMBOL_TAKEN: "UNIT_SYMBOL_TAKEN",
  UNIT_SYSTEM_IMMUTABLE: "UNIT_SYSTEM_IMMUTABLE",
  UNIT_IN_USE: "UNIT_IN_USE",
  UNIT_TYPE_IMMUTABLE: "UNIT_TYPE_IMMUTABLE",
} as const
export type UnitErrorCode = (typeof UnitErrorCode)[keyof typeof UnitErrorCode]

export interface CreateUnitInput {
  name: string
  nameAr?: string
  /** Write map for non-base locales; `en` means the base `name`. */
  nameTranslations?: Record<string, string>
  symbol: string
  type: UnitType
}

export interface UpdateUnitInput {
  name?: string
  nameAr?: string | null
  nameTranslations?: Record<string, string>
  symbol?: string
  isActive?: boolean
}

export interface UnitDto {
  id: string
  /** Null for system units. */
  orgId: string | null
  name: string
  nameAr: string | null
  nameTranslations?: Record<string, string>
  symbol: string
  type: UnitType
  isActive: boolean
  isSystem: boolean
  createdAt: string
  updatedAt: string
}

export type UnitListItemDto = UnitDto

export interface UnitListQuery {
  page?: number
  pageSize?: number
  search?: string
  type?: UnitType
  isActive?: "true" | "false"
}

export interface UnitListResponse {
  items: UnitListItemDto[]
  page: number
  pageSize: number
  total: number
}
