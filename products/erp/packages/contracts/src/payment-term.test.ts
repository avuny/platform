import { describe, expect, it } from "vitest"

import {
  DEFAULT_PAYMENT_TERM_CODE,
  PAYMENT_TERMS_MAX_PER_ORG,
  PAYMENT_TERM_METHODS,
  PaymentTermErrorCode,
  SYSTEM_PAYMENT_TERMS,
  computeDueDate,
  validateMethodDays,
} from "./payment-term.js"

/** Characterisation against books payment-term contracts at 825aa272. */
describe("computeDueDate", () => {
  it("due on receipt is the invoice date", () => {
    expect(
      computeDueDate("2026-11-26", { method: "DUE_ON_RECEIPT", days: 0 })
    ).toBe("2026-11-26")
  })
  it("net days adds calendar days across a month and year boundary", () => {
    expect(computeDueDate("2026-12-20", { method: "NET_DAYS", days: 30 })).toBe(
      "2027-01-19"
    )
  })
  it("end of month handles leap February", () => {
    expect(
      computeDueDate("2028-02-10", { method: "END_OF_MONTH", days: 0 })
    ).toBe("2028-02-29")
  })
  it("end of next month rolls over the year", () => {
    expect(
      computeDueDate("2026-12-05", { method: "END_OF_NEXT_MONTH", days: 0 })
    ).toBe("2027-01-31")
  })
  it("days after end of month", () => {
    expect(
      computeDueDate("2026-11-10", {
        method: "DAYS_AFTER_END_OF_MONTH",
        days: 10,
      })
    ).toBe("2026-12-10")
  })
})

describe("validateMethodDays", () => {
  it("methods without days must store 0", () => {
    expect(validateMethodDays("DUE_ON_RECEIPT", 0)).toBeNull()
    expect(validateMethodDays("END_OF_MONTH", 5)).toBe(
      "PAYMENT_TERM_DAYS_NOT_ALLOWED"
    )
  })
  it("methods with days need at least 1", () => {
    expect(validateMethodDays("NET_DAYS", 30)).toBeNull()
    expect(validateMethodDays("NET_DAYS", 0)).toBe(
      "PAYMENT_TERM_DAYS_REQUIRED"
    )
    expect(validateMethodDays("DAYS_AFTER_END_OF_MONTH", 0)).toBe(
      "PAYMENT_TERM_DAYS_REQUIRED"
    )
  })
})

describe("system payment terms", () => {
  it("keeps books methods, cap and fallback", () => {
    expect(PAYMENT_TERM_METHODS).toEqual([
      "DUE_ON_RECEIPT",
      "NET_DAYS",
      "END_OF_MONTH",
      "END_OF_NEXT_MONTH",
      "DAYS_AFTER_END_OF_MONTH",
    ])
    expect(PAYMENT_TERMS_MAX_PER_ORG).toBe(20)
    expect(DEFAULT_PAYMENT_TERM_CODE).toBe("DUE_ON_RECEIPT")
  })

  it("fit under the per-organization cap and have unique codes", () => {
    expect(SYSTEM_PAYMENT_TERMS.length).toBeLessThan(PAYMENT_TERMS_MAX_PER_ORG)
    expect(new Set(SYSTEM_PAYMENT_TERMS.map((t) => t.code)).size).toBe(
      SYSTEM_PAYMENT_TERMS.length
    )
    for (const term of SYSTEM_PAYMENT_TERMS)
      expect(validateMethodDays(term.method, term.days)).toBeNull()
  })

  it("error codes are their own i18n keys", () => {
    for (const [key, value] of Object.entries(PaymentTermErrorCode))
      expect(value).toBe(key)
  })
})
