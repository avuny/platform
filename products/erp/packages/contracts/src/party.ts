/**
 * ERP party contract prep (#53, ungated prep PR confirmed in
 * coordinator delta 152; full slice still gated on #36 landing +
 * Khaled admin ruling). Constants, types and pure contact
 * invariants measured from avuny/books `packages/contracts/src/party`
 * at books dev 5d44ef28 (characterisation 8065173784, field draft
 * 8068259778 on #53).
 *
 * Named divergences from books: no zod schema runtime here (this
 * package has no schema dependency; adding one is a promotion
 * decision, not assumed), no `locales/` copy (i18n keys only,
 * translations in intl), audit-event vocabulary carried without an
 * audit-sink claim, one list shape (URL list-state) instead of
 * books offset + option-cursor pairs, and tenancy named explicitly:
 * `orgId` on DTOs only, binding mechanism waits the tenancy ruling.
 * No schema, migration, api or host claim in this prep.
 */

export const PARTY_TYPES = ["PERSON", "ORGANIZATION"] as const
export type PartyType = (typeof PARTY_TYPES)[number]

export const PARTY_SALUTATIONS = [
  "MR",
  "MS",
  "MRS",
  "DR",
  "PROF",
  "OTHER",
] as const
export type PartySalutation = (typeof PARTY_SALUTATIONS)[number]

export const PARTY_ROLES = ["CUSTOMER", "VENDOR"] as const
export type PartyRole = (typeof PARTY_ROLES)[number]

export const PARTY_OPPOSITE_ROLE = {
  CUSTOMER: "VENDOR",
  VENDOR: "CUSTOMER",
} as const satisfies Record<PartyRole, PartyRole>

export const PARTY_AUDIT_EVENTS = {
  CUSTOMER_CREATED: "customer.created",
  CUSTOMER_UPDATED: "customer.updated",
  CUSTOMER_DEACTIVATED: "customer.deactivated",
  CUSTOMER_REACTIVATED: "customer.reactivated",
  VENDOR_CREATED: "vendor.created",
  VENDOR_UPDATED: "vendor.updated",
  VENDOR_DEACTIVATED: "vendor.deactivated",
  VENDOR_REACTIVATED: "vendor.reactivated",
} as const
export type PartyAuditEvent =
  (typeof PARTY_AUDIT_EVENTS)[keyof typeof PARTY_AUDIT_EVENTS]

export const PARTY_DISPLAY_NAME_MAX_LENGTH = 150
export const PARTY_LEGAL_NAME_MAX_LENGTH = 200
export const PARTY_TAX_NUMBER_MAX_LENGTH = 50
export const PARTY_WEBSITE_MAX_LENGTH = 255
export const PARTY_NOTES_MAX_LENGTH = 2000
export const PARTY_EMAIL_MAX_LENGTH = 254
export const PARTY_PHONE_MIN_DIGITS = 3
export const PARTY_PHONE_MAX_LENGTH = 32
export const PARTY_CONTACT_LABEL_MAX_LENGTH = 50
export const PARTY_ADDRESS_LINE_MAX_LENGTH = 200
export const PARTY_CITY_MAX_LENGTH = 100
export const PARTY_STATE_MAX_LENGTH = 100
export const PARTY_POSTAL_CODE_MAX_LENGTH = 20
export const PARTY_COUNTRY_CODE_PATTERN = "^[A-Z]{2}$"
export const PARTY_CONTACTS_MAX_COUNT = 10

export const PARTY_DEFAULT_PAGE = 1
export const PARTY_DEFAULT_PAGE_SIZE = 20
export const PARTY_MAX_PAGE_SIZE = 100
export const PARTY_SEARCH_MAX_LENGTH = 100

/** Error codes are i18n keys; copy lives in intl, never here. */
export const PartyErrorCode = {
  PARTY_NOT_FOUND: "PARTY_NOT_FOUND",
  PARTY_ROLE_NOT_FOUND: "PARTY_ROLE_NOT_FOUND",
  PARTY_ROLE_ALREADY_ACTIVE: "PARTY_ROLE_ALREADY_ACTIVE",
  PARTY_ROLE_INACTIVE: "PARTY_ROLE_INACTIVE",
  PARTY_CONTACT_NOT_FOUND: "PARTY_CONTACT_NOT_FOUND",
  PARTY_EMAIL_ALREADY_EXISTS: "PARTY_EMAIL_ALREADY_EXISTS",
  PARTY_SALUTATION_NOT_ALLOWED: "PARTY_SALUTATION_NOT_ALLOWED",
} as const
export type PartyErrorCode =
  (typeof PartyErrorCode)[keyof typeof PartyErrorCode]

export interface PartyEmailInput {
  id?: string
  email: string
  label?: string | null
  isPrimary?: boolean
}

export interface PartyPhoneInput {
  id?: string
  phone: string
  label?: string | null
  isPrimary?: boolean
}

export interface PartyAddressInput {
  id?: string
  label?: string | null
  addressLine1: string
  addressLine2?: string | null
  city?: string | null
  state?: string | null
  postalCode?: string | null
  countryCode?: string | null
  isPrimary?: boolean
}

export interface CreatePartyInput {
  /** At least one role, no duplicates (books invariant). */
  roles: PartyRole[]
  partyType: PartyType
  /** Not allowed when partyType is ORGANIZATION. */
  salutation?: PartySalutation | null
  displayName: string
  legalName?: string | null
  taxNumber?: string | null
  /** Absolute http/https URL when present. */
  website?: string | null
  notes?: string | null
  emails?: PartyEmailInput[]
  phones?: PartyPhoneInput[]
  addresses?: PartyAddressInput[]
}

export type UpdatePartyInput = Partial<
  Omit<CreatePartyInput, "roles" | "partyType">
>

export interface PartyRoleDto {
  role: PartyRole
  isActive: boolean
}

export interface PartyDto {
  id: string
  orgId: string
  partyType: PartyType
  salutation: PartySalutation | null
  displayName: string
  legalName: string | null
  taxNumber: string | null
  website: string | null
  notes: string | null
  roles: PartyRoleDto[]
  emails: Required<Pick<PartyEmailInput, "id" | "email" | "isPrimary">>[]
  phones: Required<Pick<PartyPhoneInput, "id" | "phone" | "isPrimary">>[]
  addresses: (Omit<PartyAddressInput, "id" | "isPrimary"> & {
    id: string
    isPrimary: boolean
  })[]
  createdAt: string
  updatedAt: string
}

export interface PartyListQuery {
  page?: number
  pageSize?: number
  search?: string
  role?: PartyRole
  isActive?: "true" | "false"
}

export interface PartyListResponse {
  items: PartyDto[]
  page: number
  pageSize: number
  total: number
}

/** Books invariant: a non-empty contact list has exactly one primary. */
export function hasExactlyOnePrimary(
  entries: readonly { isPrimary?: boolean }[]
): boolean {
  if (entries.length === 0) return true
  return entries.filter((e) => e.isPrimary === true).length === 1
}

/** Case-insensitive duplicate emails, returned lower-cased, once each. */
export function findDuplicatePartyEmails(
  emails: readonly PartyEmailInput[]
): string[] {
  const seen = new Set<string>()
  const duplicates = new Set<string>()
  for (const { email } of emails) {
    const key = email.trim().toLowerCase()
    if (seen.has(key)) duplicates.add(key)
    seen.add(key)
  }
  return [...duplicates]
}

/** True when two contact entries carry the same defined id. */
export function hasDuplicateContactIds(
  entries: readonly { id?: string }[]
): boolean {
  const seen = new Set<string>()
  for (const { id } of entries) {
    if (id === undefined) continue
    if (seen.has(id)) return true
    seen.add(id)
  }
  return false
}
