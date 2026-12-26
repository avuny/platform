/**
 * ERP warehouse contract prep (#53, next prep slice after merged
 * PR #188; full slice still gated on #36 landing + Khaled admin
 * ruling). Constants, types and pure code/address invariants
 * measured from avuny/books `packages/contracts/src/warehouse` at
 * books dev 825aa272 (field-level draft 8084347812 on #53).
 *
 * Named divergences from books, same as party.ts: no zod schema
 * runtime here (this package has no schema dependency), no
 * `locales/` copy (i18n keys only, translations in intl),
 * audit-event vocabulary carried without an audit-sink claim, one
 * list shape (URL list-state) instead of books offset +
 * option-cursor pairs, and tenancy named explicitly: `orgId` on
 * DTOs only, binding mechanism waits the tenancy ruling. No
 * schema, migration, api or host claim in this prep.
 */

export const WAREHOUSE_TYPES = ["physical", "virtual"] as const
export type WarehouseType = (typeof WAREHOUSE_TYPES)[number]
export const WAREHOUSE_TYPE_PHYSICAL = "physical" satisfies WarehouseType
export const WAREHOUSE_TYPE_VIRTUAL = "virtual" satisfies WarehouseType

export const WAREHOUSE_CODE_MIN_LENGTH = 1
export const WAREHOUSE_CODE_MAX_LENGTH = 32
/** Codes are stored uppercase; no "/" (the location separator). */
export const WAREHOUSE_CODE_REGEX = /^[A-Z0-9][A-Z0-9._-]*$/
export const WAREHOUSE_NAME_MIN_LENGTH = 1
export const WAREHOUSE_NAME_MAX_LENGTH = 120
export const WAREHOUSE_DESCRIPTION_MAX_LENGTH = 500
export const WAREHOUSE_ADDRESS_LINE_MAX_LENGTH = 200
export const WAREHOUSE_CITY_MAX_LENGTH = 100
export const WAREHOUSE_REGION_MAX_LENGTH = 100
export const WAREHOUSE_POSTAL_CODE_MAX_LENGTH = 20
/** ISO 3166-1 alpha-2. */
export const WAREHOUSE_COUNTRY_CODE_LENGTH = 2
export const WAREHOUSE_COUNTRY_CODE_REGEX = /^[A-Z]{2}$/

/** Codes users cannot take because the system creates them (transit warehouse). */
export const WAREHOUSE_RESERVED_CODES = ["TRANSIT"] as const
/** Code of the single stockable bin created when `createDefaultLocation` is set. */
export const WAREHOUSE_DEFAULT_LOCATION_CODE = "MAIN"

export const WAREHOUSE_LIST_DEFAULT_PAGE_SIZE = 20
export const WAREHOUSE_LIST_MAX_PAGE_SIZE = 100

export const WAREHOUSE_AUDIT_EVENTS = {
  CREATED: "warehouse.created",
  UPDATED: "warehouse.updated",
  DELETED: "warehouse.deleted",
  DEACTIVATED: "warehouse.deactivated",
  REACTIVATED: "warehouse.reactivated",
  DEFAULT_CHANGED: "warehouse.default_changed",
} as const
export type WarehouseAuditEvent =
  (typeof WAREHOUSE_AUDIT_EVENTS)[keyof typeof WAREHOUSE_AUDIT_EVENTS]

/** Warehouse error codes. Public API: never rename or reuse one. */
export const WarehouseErrorCode = {
  WAREHOUSE_NOT_FOUND: "WAREHOUSE_NOT_FOUND",
  WAREHOUSE_CODE_TAKEN: "WAREHOUSE_CODE_TAKEN",
  WAREHOUSE_CODE_RESERVED: "WAREHOUSE_CODE_RESERVED",
  WAREHOUSE_ADDRESS_NOT_ALLOWED: "WAREHOUSE_ADDRESS_NOT_ALLOWED",
  WAREHOUSE_SYSTEM_PROTECTED: "WAREHOUSE_SYSTEM_PROTECTED",
  WAREHOUSE_ALREADY_ACTIVE: "WAREHOUSE_ALREADY_ACTIVE",
  WAREHOUSE_ALREADY_INACTIVE: "WAREHOUSE_ALREADY_INACTIVE",
  WAREHOUSE_NOT_EMPTY: "WAREHOUSE_NOT_EMPTY",
  WAREHOUSE_IN_USE: "WAREHOUSE_IN_USE",
  WAREHOUSE_USAGE_UNAVAILABLE: "WAREHOUSE_USAGE_UNAVAILABLE",
  WAREHOUSE_DEFAULT_NOT_ELIGIBLE: "WAREHOUSE_DEFAULT_NOT_ELIGIBLE",
  WAREHOUSE_DEFAULT_PROTECTED: "WAREHOUSE_DEFAULT_PROTECTED",
} as const
export type WarehouseErrorCode =
  (typeof WarehouseErrorCode)[keyof typeof WarehouseErrorCode]

export interface WarehouseAddressInput {
  addressLine?: string | null
  city?: string | null
  region?: string | null
  postalCode?: string | null
  countryCode?: string | null
}

export interface CreateWarehouseInput extends WarehouseAddressInput {
  code: string
  name: string
  description?: string | null
  /** Defaults to "physical" at the api boundary; immutable after create. */
  type?: WarehouseType
  /** Also create one stockable bin (MAIN) so simple setups can post stock immediately. */
  createDefaultLocation?: boolean
}

/** `null` clears an optional field; `type` is immutable and not accepted here. */
export interface UpdateWarehouseInput extends WarehouseAddressInput {
  code?: string
  name?: string
  description?: string | null
}

export interface WarehouseDto {
  id: string
  orgId: string
  code: string
  name: string
  description: string | null
  type: WarehouseType
  isDefault: boolean
  isSystem: boolean
  isActive: boolean
  addressLine: string | null
  city: string | null
  region: string | null
  postalCode: string | null
  countryCode: string | null
  createdAt: string
  updatedAt: string
}

export interface WarehouseListItemDto {
  id: string
  orgId: string
  code: string
  name: string
  type: WarehouseType
  isDefault: boolean
  isSystem: boolean
  isActive: boolean
  updatedAt: string
}

export interface WarehouseListQuery {
  page?: number
  pageSize?: number
  search?: string
  type?: WarehouseType
  isActive?: "true" | "false"
  /** System warehouses (transit) are hidden from pickers unless asked for. */
  includeSystem?: "true" | "false"
}

export interface WarehouseListResponse {
  items: WarehouseListItemDto[]
  page: number
  pageSize: number
  total: number
}

/** Stored form of a user-entered code: trimmed, uppercase. */
export function normalizeWarehouseCode(code: string): string {
  return code.trim().toUpperCase()
}

export function isReservedWarehouseCode(code: string): boolean {
  return (WAREHOUSE_RESERVED_CODES as readonly string[]).includes(
    normalizeWarehouseCode(code)
  )
}

export function hasWarehouseAddress(address: WarehouseAddressInput): boolean {
  return (
    address.addressLine != null ||
    address.city != null ||
    address.region != null ||
    address.postalCode != null ||
    address.countryCode != null
  )
}

/** Virtual warehouses cannot have an address. Returns an error code or null. */
export function validateWarehouseAddress(
  type: WarehouseType,
  address: WarehouseAddressInput
): typeof WarehouseErrorCode.WAREHOUSE_ADDRESS_NOT_ALLOWED | null {
  return type === WAREHOUSE_TYPE_VIRTUAL && hasWarehouseAddress(address)
    ? WarehouseErrorCode.WAREHOUSE_ADDRESS_NOT_ALLOWED
    : null
}
