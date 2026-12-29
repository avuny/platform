import { z } from "@avuny/zod"

/**
 * ERP email delivery event vocabulary prep (#72). Values verbatim
 * from avuny/books per accepted spec `8063031885` (033 ACCEPTED
 * `8063432951`, coordinator ruling `7979509435`): OPENED/CLICKED
 * are vocabulary-only, tracking deferred. This constant is the
 * single source the future `email_delivery_events.type` CHECK list
 * derives from (spec items 2/6) — no table, migration or ingestion
 * here; those stay behind decision 3 + prerequisite tables (#56
 * erp organizations, email sends/recipients).
 */

export const EMAIL_DELIVERY_EVENT_TYPES = [
  "DELIVERED",
  "BOUNCED",
  "COMPLAINED",
  "OPENED",
  "CLICKED",
  "UNSUBSCRIBED",
] as const
export type EmailDeliveryEventType =
  (typeof EMAIL_DELIVERY_EVENT_TYPES)[number]

export const EmailDeliveryEventTypeSchema = z.enum(
  EMAIL_DELIVERY_EVENT_TYPES
)

export function isEmailDeliveryEventType(
  value: unknown
): value is EmailDeliveryEventType {
  return EmailDeliveryEventTypeSchema.safeParse(value).success
}
