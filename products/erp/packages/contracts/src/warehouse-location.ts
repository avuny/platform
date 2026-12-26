/**
 * ERP warehouse-location contract prep (#53, next prep slice after
 * merged PR #188; full slice still gated on #36 landing + Khaled
 * admin ruling). Constants, types and pure placement/flag/code/
 * bulk rules measured from avuny/books
 * `packages/contracts/src/warehouse-location` at books dev
 * 825aa272 (field-level draft 8084347812 on #53).
 *
 * Named divergences from books, same as party.ts: no zod schema
 * runtime here (this package has no schema dependency), no
 * `locales/` copy (i18n keys only, translations in intl),
 * audit-event vocabulary carried without an audit-sink claim, one
 * list shape (URL list-state) instead of books offset +
 * option-cursor pairs, and tenancy named explicitly: `orgId` on
 * DTOs only, binding mechanism waits the tenancy ruling. Books
 * tree/lookup/next-code/options route shapes stay out of prep;
 * they return with the api slice. No schema, migration, api or
 * host claim in this prep.
 */

import type { WarehouseType } from "./warehouse.js"

export const WAREHOUSE_LOCATION_TYPES = [
  "zone",
  "area",
  "dock",
  "aisle",
  "rack",
  "bay",
  "level",
  "shelf",
  "bin",
  "virtual_bin",
] as const
export type WarehouseLocationType =
  (typeof WAREHOUSE_LOCATION_TYPES)[number]

export const WAREHOUSE_LOCATION_PURPOSES = [
  "storage",
  "receiving",
  "picking",
  "shipping",
  "staging",
  "quarantine",
  "in_transit",
  "production",
] as const
export type WarehouseLocationPurpose =
  (typeof WAREHOUSE_LOCATION_PURPOSES)[number]
export const WAREHOUSE_LOCATION_DEFAULT_PURPOSE =
  "storage" satisfies WarehouseLocationPurpose

/**
 * Placement rank. A child must have a strictly greater rank than
 * its parent; levels may be skipped; any type may be a root.
 * level and shelf share a rank, so they never nest.
 */
export const WAREHOUSE_LOCATION_TYPE_RANK: Readonly<
  Record<WarehouseLocationType, number>
> = {
  zone: 1,
  area: 2,
  dock: 2,
  aisle: 3,
  rack: 4,
  bay: 5,
  level: 6,
  shelf: 6,
  bin: 7,
  virtual_bin: 7,
}
export const WAREHOUSE_LOCATION_MAX_TREE_DEPTH = 6

/** Only these types may hold stock. zone, aisle, rack and bay are structural containers. */
export const WAREHOUSE_LOCATION_STOCKABLE_TYPES = [
  "area",
  "dock",
  "level",
  "shelf",
  "bin",
  "virtual_bin",
] as const satisfies readonly WarehouseLocationType[]
/** Types that are stockable unless the caller says otherwise. */
export const WAREHOUSE_LOCATION_DEFAULT_STOCKABLE_TYPES = [
  "bin",
  "virtual_bin",
] as const satisfies readonly WarehouseLocationType[]
/** Types allowed inside a virtual warehouse; virtual_bin is allowed ONLY there. */
export const WAREHOUSE_LOCATION_VIRTUAL_WAREHOUSE_TYPES = [
  "virtual_bin",
  "area",
] as const satisfies readonly WarehouseLocationType[]

/** Capability defaults per purpose (applied only to stockable locations; explicit values win). */
export const WAREHOUSE_LOCATION_PURPOSE_FLAGS: Readonly<
  Record<
    WarehouseLocationPurpose,
    { isPickable: boolean; isReceivable: boolean }
  >
> = {
  storage: { isPickable: true, isReceivable: true },
  receiving: { isPickable: false, isReceivable: true },
  picking: { isPickable: true, isReceivable: true },
  shipping: { isPickable: false, isReceivable: false },
  staging: { isPickable: false, isReceivable: false },
  quarantine: { isPickable: false, isReceivable: true },
  in_transit: { isPickable: false, isReceivable: false },
  production: { isPickable: false, isReceivable: false },
}

export const WAREHOUSE_LOCATION_CODE_MIN_LENGTH = 1
export const WAREHOUSE_LOCATION_CODE_MAX_LENGTH = 32
/** Stored uppercase; no "/" inside a single code (it is the separator). */
export const WAREHOUSE_LOCATION_CODE_REGEX = /^[A-Z0-9][A-Z0-9._-]*$/
export const WAREHOUSE_LOCATION_CODE_PREFIX_REGEX = /^[A-Z0-9._-]*$/
export const WAREHOUSE_LOCATION_CODE_SEPARATOR = "/"
export const WAREHOUSE_LOCATION_FULL_CODE_MAX_LENGTH = 255
export const WAREHOUSE_LOCATION_NAME_MIN_LENGTH = 1
export const WAREHOUSE_LOCATION_NAME_MAX_LENGTH = 120
export const WAREHOUSE_LOCATION_BARCODE_MIN_LENGTH = 1
export const WAREHOUSE_LOCATION_BARCODE_MAX_LENGTH = 64
export const WAREHOUSE_LOCATION_BARCODE_REGEX = /^[A-Za-z0-9._-]+$/
export const WAREHOUSE_LOCATION_BARCODE_PREFIX = "LOC-"
export const WAREHOUSE_LOCATION_BARCODE_RANDOM_LENGTH = 12
export const WAREHOUSE_LOCATION_BLOCK_REASON_MAX_LENGTH = 255
export const WAREHOUSE_LOCATION_SORT_ORDER_MAX = 1_000_000

/** Decimal-string formats (numeric columns come back as strings; never convert to number). */
export const WAREHOUSE_LOCATION_DIMENSION_REGEX =
  /^(?!0+(\.0+)?$)\d{1,8}(\.\d{1,2})?$/ // numeric(10,2) mm
export const WAREHOUSE_LOCATION_WEIGHT_REGEX =
  /^(?!0+(\.0+)?$)\d{1,11}(\.\d{1,3})?$/ // numeric(14,3) kg
export const WAREHOUSE_LOCATION_VOLUME_REGEX =
  /^(?!0+(\.0+)?$)\d{1,10}(\.\d{1,4})?$/ // numeric(14,4) m3

export const WAREHOUSE_LOCATION_BULK_MAX_NODES = 5000
export const WAREHOUSE_LOCATION_BULK_MAX_LEVELS = 7
export const WAREHOUSE_LOCATION_BULK_PAD_MAX = 8
export const WAREHOUSE_LOCATION_BULK_PREFIX_MAX_LENGTH = 24
export const WAREHOUSE_LOCATION_BULK_SAMPLE_SIZE = 20
export const WAREHOUSE_LOCATION_TREE_MAX_NODES = 20000

export const WAREHOUSE_LOCATION_LIST_DEFAULT_PAGE_SIZE = 20
export const WAREHOUSE_LOCATION_LIST_MAX_PAGE_SIZE = 100

/** What a stock posting intends to do. */
export const WAREHOUSE_LOCATION_POSTING_INTENTS = [
  "receive",
  "issue",
  "move_in",
  "move_out",
  "adjust",
] as const
export type WarehouseLocationPostingIntent =
  (typeof WAREHOUSE_LOCATION_POSTING_INTENTS)[number]

/**
 * System location roles for virtual counterparties outside regular
 * physical storage (supplier receipts, customer deliveries,
 * inventory adjustments, production, in-transit).
 */
export const WAREHOUSE_LOCATION_SYSTEM_ROLES = [
  "supplier",
  "customer",
  "adjustment",
  "production",
  "transit",
] as const
export type WarehouseLocationSystemRole =
  (typeof WAREHOUSE_LOCATION_SYSTEM_ROLES)[number]

export const WAREHOUSE_LOCATION_AUDIT_EVENTS = {
  CREATED: "warehouse_location.created",
  BULK_CREATED: "warehouse_location.bulk_created",
  UPDATED: "warehouse_location.updated",
  DELETED: "warehouse_location.deleted",
  DEACTIVATED: "warehouse_location.deactivated",
  REACTIVATED: "warehouse_location.reactivated",
  MOVED: "warehouse_location.moved",
  BLOCKED: "warehouse_location.blocked",
  UNBLOCKED: "warehouse_location.unblocked",
  BARCODE_CHANGED: "warehouse_location.barcode_changed",
} as const
export type WarehouseLocationAuditEvent =
  (typeof WAREHOUSE_LOCATION_AUDIT_EVENTS)[keyof typeof WAREHOUSE_LOCATION_AUDIT_EVENTS]

/** Warehouse-location error codes. Public API: never rename or reuse one. */
export const WarehouseLocationErrorCode = {
  WAREHOUSE_LOCATION_NOT_FOUND: "WAREHOUSE_LOCATION_NOT_FOUND",
  WAREHOUSE_LOCATION_WAREHOUSE_NOT_FOUND:
    "WAREHOUSE_LOCATION_WAREHOUSE_NOT_FOUND",
  WAREHOUSE_LOCATION_PARENT_NOT_FOUND: "WAREHOUSE_LOCATION_PARENT_NOT_FOUND",
  WAREHOUSE_LOCATION_CODE_TAKEN: "WAREHOUSE_LOCATION_CODE_TAKEN",
  WAREHOUSE_LOCATION_BARCODE_TAKEN: "WAREHOUSE_LOCATION_BARCODE_TAKEN",
  WAREHOUSE_LOCATION_PARENT_WAREHOUSE_MISMATCH:
    "WAREHOUSE_LOCATION_PARENT_WAREHOUSE_MISMATCH",
  WAREHOUSE_LOCATION_INVALID_PLACEMENT:
    "WAREHOUSE_LOCATION_INVALID_PLACEMENT",
  WAREHOUSE_LOCATION_NOT_STOCKABLE_TYPE:
    "WAREHOUSE_LOCATION_NOT_STOCKABLE_TYPE",
  WAREHOUSE_LOCATION_FLAGS_INVALID: "WAREHOUSE_LOCATION_FLAGS_INVALID",
  WAREHOUSE_LOCATION_VIRTUAL_TYPE_MISMATCH:
    "WAREHOUSE_LOCATION_VIRTUAL_TYPE_MISMATCH",
  WAREHOUSE_LOCATION_CYCLE_DETECTED: "WAREHOUSE_LOCATION_CYCLE_DETECTED",
  WAREHOUSE_LOCATION_BULK_LIMIT_EXCEEDED:
    "WAREHOUSE_LOCATION_BULK_LIMIT_EXCEEDED",
  WAREHOUSE_LOCATION_TREE_TOO_LARGE: "WAREHOUSE_LOCATION_TREE_TOO_LARGE",
  WAREHOUSE_LOCATION_PARENT_IS_STOCKABLE:
    "WAREHOUSE_LOCATION_PARENT_IS_STOCKABLE",
  WAREHOUSE_LOCATION_PARENT_INACTIVE: "WAREHOUSE_LOCATION_PARENT_INACTIVE",
  WAREHOUSE_LOCATION_WAREHOUSE_INACTIVE:
    "WAREHOUSE_LOCATION_WAREHOUSE_INACTIVE",
  WAREHOUSE_LOCATION_SYSTEM_PROTECTED: "WAREHOUSE_LOCATION_SYSTEM_PROTECTED",
  WAREHOUSE_LOCATION_STOCKABLE_REQUIRES_LEAF:
    "WAREHOUSE_LOCATION_STOCKABLE_REQUIRES_LEAF",
  WAREHOUSE_LOCATION_NOT_EMPTY: "WAREHOUSE_LOCATION_NOT_EMPTY",
  WAREHOUSE_LOCATION_IN_USE: "WAREHOUSE_LOCATION_IN_USE",
  WAREHOUSE_LOCATION_USAGE_UNAVAILABLE:
    "WAREHOUSE_LOCATION_USAGE_UNAVAILABLE",
  WAREHOUSE_LOCATION_HAS_CHILDREN: "WAREHOUSE_LOCATION_HAS_CHILDREN",
  WAREHOUSE_LOCATION_HAS_ACTIVE_CHILDREN:
    "WAREHOUSE_LOCATION_HAS_ACTIVE_CHILDREN",
  WAREHOUSE_LOCATION_ALREADY_ACTIVE: "WAREHOUSE_LOCATION_ALREADY_ACTIVE",
  WAREHOUSE_LOCATION_ALREADY_INACTIVE: "WAREHOUSE_LOCATION_ALREADY_INACTIVE",
  WAREHOUSE_LOCATION_ALREADY_BLOCKED: "WAREHOUSE_LOCATION_ALREADY_BLOCKED",
  WAREHOUSE_LOCATION_NOT_BLOCKED: "WAREHOUSE_LOCATION_NOT_BLOCKED",
  WAREHOUSE_LOCATION_INACTIVE: "WAREHOUSE_LOCATION_INACTIVE",
  WAREHOUSE_LOCATION_BLOCKED: "WAREHOUSE_LOCATION_BLOCKED",
  WAREHOUSE_LOCATION_NOT_STOCKABLE: "WAREHOUSE_LOCATION_NOT_STOCKABLE",
  WAREHOUSE_LOCATION_NOT_RECEIVABLE: "WAREHOUSE_LOCATION_NOT_RECEIVABLE",
  WAREHOUSE_LOCATION_NOT_PICKABLE: "WAREHOUSE_LOCATION_NOT_PICKABLE",
  WAREHOUSE_LOCATION_BULK_CODE_COLLISION:
    "WAREHOUSE_LOCATION_BULK_CODE_COLLISION",
} as const
export type WarehouseLocationErrorCode =
  (typeof WarehouseLocationErrorCode)[keyof typeof WarehouseLocationErrorCode]

/** Dimensions are millimetres, weight kilograms, volume cubic metres. Decimal strings. */
export interface WarehouseLocationMeasures {
  width?: string | null
  height?: string | null
  depth?: string | null
  maxWeight?: string | null
  maxVolume?: string | null
}

export interface CreateWarehouseLocationInput
  extends WarehouseLocationMeasures {
  /** Omit or null to create a root location. */
  parentId?: string | null
  code: string
  /** Defaults to the code. */
  name?: string
  type: WarehouseLocationType
  /** Defaults to the parent's purpose, then storage. */
  purpose?: WarehouseLocationPurpose
  /** Flags default from type and purpose; explicit values win. */
  isStockable?: boolean
  isPickable?: boolean
  isReceivable?: boolean
  /** Omit to auto-generate an opaque barcode. */
  barcode?: string
  sortOrder?: number
}

export interface UpdateWarehouseLocationInput
  extends WarehouseLocationMeasures {
  code?: string
  name?: string
  type?: WarehouseLocationType
  purpose?: WarehouseLocationPurpose
  /** With a purpose change: copy the purpose (and its default flags) to every descendant. */
  applyToDescendants?: boolean
  isStockable?: boolean
  isPickable?: boolean
  isReceivable?: boolean
  sortOrder?: number
}

export interface MoveWarehouseLocationInput {
  /** New parent in the same warehouse; null moves the location to the root. */
  parentId: string | null
  sortOrder?: number
}

export interface BlockWarehouseLocationInput {
  reason: string
}

export interface BulkCreateWarehouseLocationsInput {
  parentId?: string | null
  levels: BulkLevel[]
  purpose?: WarehouseLocationPurpose
  /** Report counts and sample codes without writing anything. */
  dryRun?: boolean
}

export interface BulkCreateWarehouseLocationsResult {
  dryRun: boolean
  total: number
  countsByType: Partial<Record<WarehouseLocationType, number>>
  sampleFullCodes: string[]
}

export interface WarehouseLocationDto {
  id: string
  orgId: string
  warehouseId: string
  parentId: string | null
  code: string
  fullCode: string
  name: string
  type: WarehouseLocationType
  purpose: WarehouseLocationPurpose
  treeDepth: number
  barcode: string | null
  sortOrder: number
  isStockable: boolean
  isPickable: boolean
  isReceivable: boolean
  isActive: boolean
  isBlocked: boolean
  blockedReason: string | null
  blockedAt: string | null
  /** True when the location or any ancestor is blocked. */
  effectiveIsBlocked: boolean
  hasChildren: boolean
  width: string | null
  height: string | null
  depth: string | null
  maxWeight: string | null
  maxVolume: string | null
  createdAt: string
  updatedAt: string
}

export interface WarehouseLocationListItemDto {
  id: string
  orgId: string
  warehouseId: string
  parentId: string | null
  code: string
  fullCode: string
  name: string
  type: WarehouseLocationType
  purpose: WarehouseLocationPurpose
  treeDepth: number
  barcode: string | null
  sortOrder: number
  isStockable: boolean
  isPickable: boolean
  isReceivable: boolean
  isActive: boolean
  isBlocked: boolean
  effectiveIsBlocked: boolean
  updatedAt: string
}

export interface WarehouseLocationListQuery {
  page?: number
  pageSize?: number
  /** Matches code, name, full code or barcode. */
  search?: string
  warehouseId?: string
  parentId?: string
  rootOnly?: "true" | "false"
  type?: WarehouseLocationType
  purpose?: WarehouseLocationPurpose
  isStockable?: "true" | "false"
  isPickable?: "true" | "false"
  isReceivable?: "true" | "false"
  isActive?: "true" | "false"
  /** Effective: true when the location or any ancestor is blocked. */
  isBlocked?: "true" | "false"
  /** Stockable, active, in an active warehouse and not effectively blocked. */
  usable?: "true" | "false"
}

export interface WarehouseLocationListResponse {
  items: WarehouseLocationListItemDto[]
  page: number
  pageSize: number
  total: number
}

/* ---------- pure rules (shared by the api, authoritative, and the web, early feedback) ---------- */

export interface LocationFlags {
  isStockable: boolean
  isPickable: boolean
  isReceivable: boolean
}

type FlagError =
  | typeof WarehouseLocationErrorCode.WAREHOUSE_LOCATION_NOT_STOCKABLE_TYPE
  | typeof WarehouseLocationErrorCode.WAREHOUSE_LOCATION_FLAGS_INVALID

export function isStockableType(type: WarehouseLocationType): boolean {
  return (WAREHOUSE_LOCATION_STOCKABLE_TYPES as readonly string[]).includes(
    type
  )
}

/** A child's rank must be strictly greater than its parent's. A root (null parent) is always fine. */
export function isPlacementAllowed(
  parentType: WarehouseLocationType | null,
  childType: WarehouseLocationType
): boolean {
  if (parentType === null) return true
  return (
    WAREHOUSE_LOCATION_TYPE_RANK[childType] >
    WAREHOUSE_LOCATION_TYPE_RANK[parentType]
  )
}

/** virtual_bin only exists in virtual warehouses, which in turn hold only virtual_bin and area. */
export function isTypeAllowedInWarehouse(
  warehouseType: WarehouseType,
  type: WarehouseLocationType
): boolean {
  if (warehouseType === "virtual") {
    return (
      WAREHOUSE_LOCATION_VIRTUAL_WAREHOUSE_TYPES as readonly string[]
    ).includes(type)
  }
  return type !== "virtual_bin"
}

/** Flags a location gets when the caller states nothing. */
export function defaultFlags(
  type: WarehouseLocationType,
  purpose: WarehouseLocationPurpose
): LocationFlags {
  const isStockable = (
    WAREHOUSE_LOCATION_DEFAULT_STOCKABLE_TYPES as readonly string[]
  ).includes(type)
  const fromPurpose = WAREHOUSE_LOCATION_PURPOSE_FLAGS[purpose]
  return {
    isStockable,
    isPickable: isStockable && fromPurpose.isPickable,
    isReceivable: isStockable && fromPurpose.isReceivable,
  }
}

/** Checks a final flag combination against the type. Returns an error code or null. */
export function validateFlags(
  type: WarehouseLocationType,
  flags: LocationFlags
): FlagError | null {
  if (flags.isStockable && !isStockableType(type)) {
    return WarehouseLocationErrorCode.WAREHOUSE_LOCATION_NOT_STOCKABLE_TYPE
  }
  if ((flags.isPickable || flags.isReceivable) && !flags.isStockable) {
    return WarehouseLocationErrorCode.WAREHOUSE_LOCATION_FLAGS_INVALID
  }
  return null
}

/** Defaults first, explicit values on top, then validation. */
export function resolveFlags(input: {
  type: WarehouseLocationType
  purpose: WarehouseLocationPurpose
  isStockable?: boolean
  isPickable?: boolean
  isReceivable?: boolean
}): { ok: true; flags: LocationFlags } | { ok: false; error: FlagError } {
  const base = defaultFlags(input.type, input.purpose)
  const isStockable = input.isStockable ?? base.isStockable
  const purposeFlags = WAREHOUSE_LOCATION_PURPOSE_FLAGS[input.purpose]
  const flags: LocationFlags = {
    isStockable,
    isPickable: input.isPickable ?? (isStockable && purposeFlags.isPickable),
    isReceivable:
      input.isReceivable ?? (isStockable && purposeFlags.isReceivable),
  }
  const error = validateFlags(input.type, flags)
  return error ? { ok: false, error } : { ok: true, flags }
}

export function buildFullCode(
  parentFullCode: string | null,
  code: string
): string {
  return parentFullCode
    ? `${parentFullCode}${WAREHOUSE_LOCATION_CODE_SEPARATOR}${code}`
    : code
}

export function formatGeneratedCode(
  prefix: string,
  n: number,
  pad: number
): string {
  return `${prefix}${String(n).padStart(pad, "0")}`
}

/**
 * Next free sibling code for a prefix: highest existing numeric suffix + 1,
 * or 1. Returns "" when that code would violate the code invariants
 * (pattern or 32-character limit), so a suggestion is never an invalid code.
 */
export function suggestNextCode(
  prefix: string,
  siblingCodes: readonly string[],
  pad: number
): string {
  const p = prefix.toUpperCase()
  // BigInt: suffixes can exceed Number.MAX_SAFE_INTEGER within the
  // 32-character code limit, where max + 1 === max in floating point.
  let max = 0n
  for (const code of siblingCodes) {
    const upper = code.toUpperCase()
    if (!upper.startsWith(p)) continue
    const rest = upper.slice(p.length)
    if (/^\d+$/.test(rest) && BigInt(rest) > max) max = BigInt(rest)
  }
  const code = `${p}${String(max + 1n).padStart(pad, "0")}`
  return code.length <= WAREHOUSE_LOCATION_CODE_MAX_LENGTH &&
    WAREHOUSE_LOCATION_CODE_REGEX.test(code)
    ? code
    : ""
}

/* ---------- bulk generation ---------- */

export interface BulkLevel {
  type: WarehouseLocationType
  prefix: string
  start: number
  count: number
  pad: number
}

export interface BulkPlannedNode {
  /** Position in the plan; parents always come before their children. */
  index: number
  /** null means the node hangs directly under the request's parent (or is a root). */
  parentIndex: number | null
  level: number
  type: WarehouseLocationType
  code: string
}

/**
 * Whether every level's inputs generate only valid codes within the bulk
 * limits books enforced in its zod schema (dropped here, so the bounds live
 * in this gate): 1..WAREHOUSE_LOCATION_BULK_MAX_LEVELS levels, integer
 * start/count each at most WAREHOUSE_LOCATION_BULK_MAX_NODES, total nodes
 * at most that cap, pad within its limit, an uppercase-normalised prefix
 * matching the prefix pattern, and first/last generated codes matching
 * the code pattern within the code length limit (intermediate codes share
 * the prefix and grow monotonically, so the ends bound them).
 */
export function validateBulkLevelInputs(
  levels: readonly BulkLevel[]
): boolean {
  if (
    levels.length < 1 ||
    levels.length > WAREHOUSE_LOCATION_BULK_MAX_LEVELS
  ) {
    return false
  }
  let running = 1
  let total = 0
  for (const level of levels) {
    if (
      !Number.isSafeInteger(level.start) ||
      level.start < 0 ||
      level.start > WAREHOUSE_LOCATION_BULK_MAX_NODES ||
      !Number.isSafeInteger(level.count) ||
      level.count < 1 ||
      level.count > WAREHOUSE_LOCATION_BULK_MAX_NODES ||
      level.count - 1 > Number.MAX_SAFE_INTEGER - level.start ||
      !Number.isSafeInteger(level.pad) ||
      level.pad < 0 ||
      level.pad > WAREHOUSE_LOCATION_BULK_PAD_MAX
    ) {
      return false
    }
    const prefix = level.prefix.toUpperCase()
    if (
      prefix.length > WAREHOUSE_LOCATION_BULK_PREFIX_MAX_LENGTH ||
      !WAREHOUSE_LOCATION_CODE_PREFIX_REGEX.test(prefix)
    ) {
      return false
    }
    for (const n of [level.start, level.start + level.count - 1]) {
      const code = formatGeneratedCode(prefix, n, level.pad)
      if (
        code.length > WAREHOUSE_LOCATION_CODE_MAX_LENGTH ||
        !WAREHOUSE_LOCATION_CODE_REGEX.test(code)
      ) {
        return false
      }
    }
    running *= level.count
    total += running
    if (total > WAREHOUSE_LOCATION_BULK_MAX_NODES) return false
  }
  return true
}

/**
 * Total nodes the levels would create, or Infinity when the inputs are
 * invalid or exceed the bulk cap (fail closed: callers use this as the
 * cap check before planBulkCreate, so the counter must agree with the
 * planner — an invalid request the planner would plan as [] must never
 * report a successful total).
 */
export function countBulkNodes(levels: readonly BulkLevel[]): number {
  if (!validateBulkLevelInputs(levels)) return Infinity
  let running = 1
  let total = 0
  for (const level of levels) {
    running *= level.count
    total += running
    if (total > WAREHOUSE_LOCATION_BULK_MAX_NODES) return Infinity
  }
  return total
}

/** Ranks must strictly increase from the parent through every level. */
export function validateBulkLevels(
  parentType: WarehouseLocationType | null,
  levels: readonly BulkLevel[]
): boolean {
  let previous = parentType
  for (const level of levels) {
    if (!isPlacementAllowed(previous, level.type)) return false
    previous = level.type
  }
  return true
}

/**
 * Expands levels into a cross-product tree. Numbering restarts under
 * every parent. Prefixes are uppercase-normalised like suggestNextCode.
 * Returns no plan when validateBulkLevelInputs rejects the levels, so a
 * plan never carries a code that violates the code invariants.
 */
export function planBulkCreate(
  levels: readonly BulkLevel[]
): BulkPlannedNode[] {
  if (!validateBulkLevelInputs(levels)) return []
  const nodes: BulkPlannedNode[] = []
  let previousLevel: number[] = []
  levels.forEach((level, levelIndex) => {
    const parents: (number | null)[] =
      levelIndex === 0 ? [null] : previousLevel
    const current: number[] = []
    for (const parentIndex of parents) {
      for (let i = 0; i < level.count; i++) {
        const index = nodes.length
        nodes.push({
          index,
          parentIndex,
          level: levelIndex,
          type: level.type,
          code: formatGeneratedCode(
            level.prefix.toUpperCase(),
            level.start + i,
            level.pad
          ),
        })
        current.push(index)
      }
    }
    previousLevel = current
  })
  return nodes
}
