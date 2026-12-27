import { describe, expect, it } from "vitest"

import {
  PARTY_CONTACTS_MAX_COUNT,
  PARTY_COUNTRY_CODE_PATTERN,
  PARTY_DEFAULT_PAGE_SIZE,
  PARTY_DISPLAY_NAME_MAX_LENGTH,
  PARTY_MAX_PAGE_SIZE,
  PARTY_OPPOSITE_ROLE,
  PARTY_ROLES,
  PARTY_SALUTATIONS,
  PARTY_TYPES,
  PartyErrorCode,
  findDuplicatePartyEmails,
  hasDuplicateContactIds,
  hasExactlyOnePrimary,
} from "./party.js"

/** Characterisation against books party contracts at 5d44ef28. */
describe("party constants", () => {
  it("keeps books type, salutation and role vocabularies", () => {
    expect(PARTY_TYPES).toEqual(["PERSON", "ORGANIZATION"])
    expect(PARTY_SALUTATIONS).toEqual(["MR", "MS", "MRS", "DR", "PROF", "OTHER"])
    expect(PARTY_ROLES).toEqual(["CUSTOMER", "VENDOR"])
    expect(PARTY_OPPOSITE_ROLE.CUSTOMER).toBe("VENDOR")
    expect(PARTY_OPPOSITE_ROLE.VENDOR).toBe("CUSTOMER")
  })

  it("keeps books length and pagination bounds", () => {
    expect(PARTY_DISPLAY_NAME_MAX_LENGTH).toBe(150)
    expect(PARTY_CONTACTS_MAX_COUNT).toBe(10)
    expect(PARTY_DEFAULT_PAGE_SIZE).toBe(20)
    expect(PARTY_MAX_PAGE_SIZE).toBe(100)
    expect(new RegExp(PARTY_COUNTRY_CODE_PATTERN).test("EG")).toBe(true)
    expect(new RegExp(PARTY_COUNTRY_CODE_PATTERN).test("eg")).toBe(false)
  })

  it("error codes are their own i18n keys", () => {
    for (const [key, value] of Object.entries(PartyErrorCode))
      expect(value).toBe(key)
  })
})

describe("party contact invariants", () => {
  it("exactly one primary in a non-empty list", () => {
    expect(hasExactlyOnePrimary([])).toBe(true)
    expect(hasExactlyOnePrimary([{ isPrimary: true }, {}])).toBe(true)
    expect(hasExactlyOnePrimary([{}, {}])).toBe(false)
    expect(
      hasExactlyOnePrimary([{ isPrimary: true }, { isPrimary: true }])
    ).toBe(false)
  })

  it("duplicate emails are case-insensitive and reported once", () => {
    expect(
      findDuplicatePartyEmails([
        { email: "A@example.com" },
        { email: "a@example.com" },
        { email: "b@example.com" },
      ])
    ).toEqual(["a@example.com"])
    expect(findDuplicatePartyEmails([{ email: "a@example.com" }])).toEqual([])
  })

  it("duplicate defined contact ids are detected, undefined ignored", () => {
    expect(hasDuplicateContactIds([{ id: "1" }, { id: "1" }])).toBe(true)
    expect(hasDuplicateContactIds([{}, {}])).toBe(false)
    expect(hasDuplicateContactIds([{ id: "1" }, { id: "2" }])).toBe(false)
  })
})
