import { describe, expect, it } from "vitest"

import {
  EMAIL_DELIVERY_EVENT_TYPES,
  EmailDeliveryEventTypeSchema,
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

  it("schema accepts every vocabulary value and refuses anything else", () => {
    for (const type of EMAIL_DELIVERY_EVENT_TYPES)
      expect(EmailDeliveryEventTypeSchema.parse(type)).toBe(type)
    expect(EmailDeliveryEventTypeSchema.safeParse("delivered").success).toBe(
      false
    )
    expect(EmailDeliveryEventTypeSchema.safeParse("SENT").success).toBe(false)
    expect(EmailDeliveryEventTypeSchema.safeParse("").success).toBe(false)
    expect(EmailDeliveryEventTypeSchema.safeParse(null).success).toBe(false)
    expect(EmailDeliveryEventTypeSchema.safeParse(undefined).success).toBe(
      false
    )
    expect(EmailDeliveryEventTypeSchema.safeParse(42).success).toBe(false)
  })

  it("guard agrees with the schema", () => {
    for (const type of EMAIL_DELIVERY_EVENT_TYPES)
      expect(isEmailDeliveryEventType(type)).toBe(true)
    expect(isEmailDeliveryEventType("delivered")).toBe(false)
    expect(isEmailDeliveryEventType(null)).toBe(false)
  })
})
