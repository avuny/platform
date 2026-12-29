import { describe, expect, it } from "vitest"

import {
  EMAIL_DELIVERY_EVENT_TYPES,
  isEmailDeliveryEventType,
} from "./email-delivery-event.js"

/** Vocabulary parity against books, per accepted spec 8063031885. */
describe("email delivery event vocabulary", () => {
  it("keeps the books event types verbatim, in order", () => {
    expect(EMAIL_DELIVERY_EVENT_TYPES).toEqual([
      "DELIVERED",
      "BOUNCED",
      "COMPLAINED",
      "OPENED",
      "CLICKED",
      "UNSUBSCRIBED",
    ])
  })

  it("has no duplicates (future CHECK list derives from this constant)", () => {
    expect(new Set(EMAIL_DELIVERY_EVENT_TYPES).size).toBe(
      EMAIL_DELIVERY_EVENT_TYPES.length
    )
  })

  it("guard accepts every vocabulary value and refuses anything else", () => {
    for (const type of EMAIL_DELIVERY_EVENT_TYPES)
      expect(isEmailDeliveryEventType(type)).toBe(true)
    expect(isEmailDeliveryEventType("delivered")).toBe(false)
    expect(isEmailDeliveryEventType("SENT")).toBe(false)
    expect(isEmailDeliveryEventType("")).toBe(false)
    expect(isEmailDeliveryEventType(null)).toBe(false)
    expect(isEmailDeliveryEventType(undefined)).toBe(false)
    expect(isEmailDeliveryEventType(42)).toBe(false)
  })
})
