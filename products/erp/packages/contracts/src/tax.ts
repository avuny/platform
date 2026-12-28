/**
 * ERP tax code + rate contract prep (#53, slice #311 routed in
 * fleet post 8152662417 on board #226; full slice still gated on
 * #36 landing + Khaled admin ruling). Constants, types, error
 * codes and pure validators measured from avuny/books
 * `packages/contracts/src/tax/{constants,errors,schemas}.ts` at
 * books dev e6456fd7.
 *
 * Rates are integer basis points and no statutory number lives
 * here (books T4): rates, brackets and thresholds are data,
 * entered and signed off by people — none is invented in this
 * prep. Tax groups/classes/rules, the calculator, classification,
 * coverage, reports, reversal and country packs are the next
 * slice, not claimed here.
 *
 * Named divergences from books, same as party/payment-term prep:
 * no zod schema runtime here (this package has no schema
 * dependency), no `locales/` copy (i18n keys only, translations
 * in intl), no non-base-locale name map (waits the translation
 * contract), and tenancy named explicitly: `orgId` on DTOs only,
 * binding mechanism waits the tenancy ruling. No schema,
 * migration, api, host or seed claim in this prep.
 */

export const TAX_BEHAVIORS = [
  "ADDED",
  "INCLUDED",
  "WITHHELD",
  "EXEMPT",
  "ZERO_RATED",
] as const
export type TaxBehavior = (typeof TAX_BEHAVIORS)[number]

/** Base a group member is computed on. `NET_PLUS_PREVIOUS` is the compound case. */
export const TAX_COMPONENT_BASES = ["NET", "NET_PLUS_PREVIOUS"] as const
export type TaxComponentBase = (typeof TAX_COMPONENT_BASES)[number]

/** Base a withheld component is computed on. */
export const TAX_WITHHOLDING_BASES = ["NET", "GROSS"] as const
export type TaxWithholdingBase = (typeof TAX_WITHHOLDING_BASES)[number]

/** `PER_LINE` is the default; `PER_DOCUMENT` is an organization or document option. */
export const TAX_ROUNDING_MODES = ["PER_LINE", "PER_DOCUMENT"] as const
export type TaxRoundingMode = (typeof TAX_ROUNDING_MODES)[number]
export const TAX_DEFAULT_ROUNDING_MODE: TaxRoundingMode = "PER_LINE"

/**
 * Whether a document line's tax came from the organization's
 * classification. `TAX_RESOLVED` means a classification was found
 * and priced; `TAX_NOT_CONFIGURED` means the organization has
 * none, and the line proceeds with that stated rather than as a
 * zero that looks rated. `TAX_UNKNOWN` is history only: rows
 * written before the status existed. It is never written by new
 * code.
 */
export const TAX_LINE_STATUSES = [
  "TAX_RESOLVED",
  "TAX_NOT_CONFIGURED",
  "TAX_UNKNOWN",
] as const
export type TaxLineStatus = (typeof TAX_LINE_STATUSES)[number]

/** The statuses new code may write. `TAX_UNKNOWN` is deliberately absent. */
export const TAX_WRITABLE_LINE_STATUSES = [
  "TAX_RESOLVED",
  "TAX_NOT_CONFIGURED",
] as const

/**
 * Narrows a stored text column to the status union. A value
 * outside the set means schema and code have drifted, which is
 * worth an error rather than a cast.
 */
export function toTaxLineStatus(value: string): TaxLineStatus {
  const found = TAX_LINE_STATUSES.find((status) => status === value)
  if (!found) throw new Error(`unknown tax line status: ${value}`)
  return found
}

/** Basis points: 10000 bps is 100 percent. */
export const TAX_BPS_DENOMINATOR = 10000n
export const TAX_RATE_BPS_MIN = 0
export const TAX_RATE_BPS_MAX = 10000

/** Largest absolute amount, in minor units, the calculator accepts or produces. */
export const TAX_MAX_AMOUNT_MINOR = 999_999_999_999_999n

export const TAX_MAX_COMPONENTS_PER_LINE = 8
export const TAX_MAX_LINES_PER_DOCUMENT = 2000
export const TAX_MAX_BRACKETS = 32

export const TAX_CODE_KINDS = [
  "VAT",
  "WITHHOLDING",
  "INCOME",
  "TABLE",
  "STAMP",
  "OTHER",
] as const
export type TaxCodeKind = (typeof TAX_CODE_KINDS)[number]

/** Kinds that count as statutory: activation needs a sign-off. */
export const TAX_STATUTORY_KINDS = [
  "VAT",
  "WITHHOLDING",
  "INCOME",
  "TABLE",
  "STAMP",
] as const satisfies readonly TaxCodeKind[]

/**
 * Whether activating a code of this kind needs a human sign-off.
 * An unknown kind (stored-text drift) throws rather than failing
 * open to "no sign-off required", matching `toTaxLineStatus`.
 */
export function taxKindRequiresSignoff(kind: TaxCodeKind): boolean {
  if (!(TAX_CODE_KINDS as readonly string[]).includes(kind))
    throw new Error(`unknown tax code kind: ${kind}`)
  return (TAX_STATUTORY_KINDS as readonly TaxCodeKind[]).includes(kind)
}

export const TAX_DIRECTIONS = ["SALES", "PURCHASES", "BOTH", "PAYROLL"] as const
export type TaxDirection = (typeof TAX_DIRECTIONS)[number]

/** Starts DRAFT. ACTIVE needs sign-off for statutory kinds. INACTIVE hides it from new documents. */
export const TAX_CODE_STATUSES = ["DRAFT", "ACTIVE", "INACTIVE"] as const
export type TaxCodeStatus = (typeof TAX_CODE_STATUSES)[number]
export const TAX_CODE_DEFAULT_STATUS: TaxCodeStatus = "DRAFT"

export const TAX_CLASS_KINDS = ["ITEM", "PARTY"] as const
export type TaxClassKind = (typeof TAX_CLASS_KINDS)[number]

export const TAX_DOCUMENT_TYPES = [
  "SALES_ORDER",
  "SALES_INVOICE",
  "SALES_CREDIT_NOTE",
  "PURCHASE_ORDER",
  "PURCHASE_RECEIPT",
  "VENDOR_BILL",
  "SUPPLIER_CREDIT_NOTE",
  "EXPENSE",
  "PAYROLL",
] as const
export type TaxDocumentType = (typeof TAX_DOCUMENT_TYPES)[number]

export const TAX_CODE_MAX_LENGTH = 40
export const TAX_NAME_MAX_LENGTH = 120
export const TAX_SOURCE_REF_MAX_LENGTH = 500
export const TAX_NOTE_MAX_LENGTH = 500
export const TAX_REGISTRATION_NUMBER_MAX_LENGTH = 60
export const TAX_REFERENCE_MAX_LENGTH = 120
export const TAX_REGION_MAX_LENGTH = 60
export const TAX_GROUP_MAX_MEMBERS = TAX_MAX_COMPONENTS_PER_LINE
export const TAX_DATE_PATTERN = "^\\d{4}-\\d{2}-\\d{2}$"

/** Tax error codes. Public API: never rename or reuse one. */
export const TaxErrorCode = {
  TAX_CODE_NOT_FOUND: "TAX_CODE_NOT_FOUND",
  TAX_CODE_INACTIVE: "TAX_CODE_INACTIVE",
  TAX_RATE_NOT_EFFECTIVE: "TAX_RATE_NOT_EFFECTIVE",
  TAX_RATE_OVERLAP: "TAX_RATE_OVERLAP",
  TAX_SIGNOFF_REQUIRED: "TAX_SIGNOFF_REQUIRED",
  TAX_CURRENCY_UNSUPPORTED: "TAX_CURRENCY_UNSUPPORTED",
  TAX_ACCOUNT_MAPPING_MISSING: "TAX_ACCOUNT_MAPPING_MISSING",
  TAX_LEGACY_MIXED_LINE: "TAX_LEGACY_MIXED_LINE",
  TAX_CODE_TAKEN: "TAX_CODE_TAKEN",
  TAX_CODE_NOT_DRAFT: "TAX_CODE_NOT_DRAFT",
  TAX_DIRECTION_MISMATCH: "TAX_DIRECTION_MISMATCH",
  TAX_GROUP_NOT_FOUND: "TAX_GROUP_NOT_FOUND",
  TAX_GROUP_INVALID: "TAX_GROUP_INVALID",
  TAX_GROUP_NOT_DRAFT: "TAX_GROUP_NOT_DRAFT",
  TAX_CLASS_NOT_FOUND: "TAX_CLASS_NOT_FOUND",
  TAX_CLASS_IN_USE: "TAX_CLASS_IN_USE",
  TAX_RULE_INVALID: "TAX_RULE_INVALID",
  TAX_RULE_NOT_FOUND: "TAX_RULE_NOT_FOUND",
  TAX_CLASS_UNRESOLVED: "TAX_CLASS_UNRESOLVED",
  TAX_RULE_UNRESOLVED: "TAX_RULE_UNRESOLVED",
  TAX_JURISDICTION_REQUIRED: "TAX_JURISDICTION_REQUIRED",
  TAX_REGION_NOT_USABLE: "TAX_REGION_NOT_USABLE",
  TAX_PARTY_PROFILE_NOT_FOUND: "TAX_PARTY_PROFILE_NOT_FOUND",
  TAX_LINE_SNAPSHOT_EXISTS: "TAX_LINE_SNAPSHOT_EXISTS",
  TAX_CALC_NO_LINES: "TAX_CALC_NO_LINES",
  TAX_CALC_TOO_MANY_LINES: "TAX_CALC_TOO_MANY_LINES",
  TAX_CALC_NO_COMPONENTS: "TAX_CALC_NO_COMPONENTS",
  TAX_CALC_TOO_MANY_COMPONENTS: "TAX_CALC_TOO_MANY_COMPONENTS",
  TAX_CALC_INVALID_RATE: "TAX_CALC_INVALID_RATE",
  TAX_CALC_MIXED_BEHAVIOR: "TAX_CALC_MIXED_BEHAVIOR",
  TAX_CALC_INVALID_BASE: "TAX_CALC_INVALID_BASE",
  TAX_CALC_AMOUNT_OUT_OF_BOUNDS: "TAX_CALC_AMOUNT_OUT_OF_BOUNDS",
  TAX_CALC_INVALID_BRACKETS: "TAX_CALC_INVALID_BRACKETS",
  TAX_CALC_INVALID_PERIOD_SCALE: "TAX_CALC_INVALID_PERIOD_SCALE",
} as const
export type TaxErrorCode = (typeof TaxErrorCode)[keyof typeof TaxErrorCode]

export interface TaxCodeDto {
  id: string
  orgId: string
  code: string
  nameEn: string
  nameAr: string
  kind: TaxCodeKind
  direction: TaxDirection
  behavior: TaxBehavior
  withholdingBase: TaxWithholdingBase | null
  recoverable: boolean
  status: TaxCodeStatus
  sourceRef: string | null
  systemKey: string | null
  signedOffBy: string | null
  signedOffAt: string | null
  createdAt: string
  updatedAt: string
}

export interface CreateTaxCodeInput {
  code: string
  nameEn: string
  nameAr: string
  kind: TaxCodeKind
  direction: TaxDirection
  behavior: TaxBehavior
  withholdingBase?: TaxWithholdingBase
  recoverable?: boolean
  sourceRef?: string
}

export interface UpdateTaxCodeInput {
  nameEn?: string
  nameAr?: string
  recoverable?: boolean
  sourceRef?: string | null
}

export interface TaxCodeListResponse {
  items: TaxCodeDto[]
}

export interface TaxRateDto {
  id: string
  orgId: string
  taxCodeId: string
  rateBps: number
  /** `YYYY-MM-DD`. */
  effectiveFrom: string
  /** `YYYY-MM-DD`, or null for open-ended. */
  effectiveTo: string | null
  note: string | null
  createdAt: string
  updatedAt: string
}

export interface CreateTaxRateInput {
  taxCodeId: string
  rateBps: number
  effectiveFrom: string
  effectiveTo?: string | null
  note?: string
}

export interface TaxRateListResponse {
  items: TaxRateDto[]
}

/**
 * Rate check mirroring the books calculator: integer basis
 * points inside 0..10000, and an `EXEMPT`/`ZERO_RATED` component
 * must carry exactly 0. Returns an error code or null.
 */
export function validateTaxComponentRate(
  behavior: TaxBehavior,
  rateBps: number
): typeof TaxErrorCode.TAX_CALC_INVALID_RATE | null {
  if (
    !Number.isInteger(rateBps) ||
    rateBps < TAX_RATE_BPS_MIN ||
    rateBps > TAX_RATE_BPS_MAX
  )
    return TaxErrorCode.TAX_CALC_INVALID_RATE
  if ((behavior === "EXEMPT" || behavior === "ZERO_RATED") && rateBps !== 0)
    return TaxErrorCode.TAX_CALC_INVALID_RATE
  return null
}

const TAX_DATE_RE = new RegExp(TAX_DATE_PATTERN)

const TAX_DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]

/**
 * A real calendar date in `YYYY-MM-DD` shape: month 01-12 and a
 * day that exists in that month of that year (leap years
 * included). Shape alone would accept `2026-13-01` or
 * `2026-02-31`, which must fail closed for effective-dated rates.
 */
function isTaxCalendarDate(value: string): boolean {
  if (!TAX_DATE_RE.test(value)) return false
  const year = Number(value.slice(0, 4))
  const month = Number(value.slice(5, 7))
  const day = Number(value.slice(8, 10))
  if (year < 1 || month < 1 || month > 12 || day < 1) return false
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
  const daysInMonth =
    month === 2 && leap ? 29 : (TAX_DAYS_IN_MONTH[month - 1] ?? 0)
  return day <= daysInMonth
}

/**
 * Effective-range check: both dates real `YYYY-MM-DD` calendar
 * dates (a malformed or impossible date fails closed),
 * `effectiveTo` null is open-ended, and an end before the start
 * is invalid. Equal start/end is allowed (a single-day rate).
 */
export function isTaxEffectiveRangeValid(
  effectiveFrom: string,
  effectiveTo: string | null
): boolean {
  if (!isTaxCalendarDate(effectiveFrom)) return false
  if (effectiveTo === null) return true
  if (!isTaxCalendarDate(effectiveTo)) return false
  return effectiveTo >= effectiveFrom
}
