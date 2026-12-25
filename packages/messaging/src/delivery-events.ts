/**
 * Delivery-event contract + in-memory store (#117, ungated slice of
 * the parked #72 persisted slice).
 *
 * Books-first TAKE / FIX / ABANDON / NEW, characterised file-by-file:
 *
 * TAKE — exact books vocabulary and row semantics:
 * - Type values verbatim from books
 *   `packages/contracts/src/email/constants.ts`
 *   (`EMAIL_DELIVERY_EVENT_TYPES`, SPEC §5.5; OPENED/CLICKED exist
 *   from day one, tracking deferred D-EMAIL-8) and the type CHECK in
 *   `packages/db/src/schema/email/email-delivery-events.ts`.
 * - Record fields mirror that table's columns: `orgId`,
 *   `sendRecipientId`, `provider`, `providerEventId`, `type`,
 *   `occurredAt`, `payload`, plus generated `id` / `createdAt`.
 * - Unique `(provider, providerEventId)`
 *   (`ux_email_delivery_event_provider_event`): a redelivered
 *   provider webhook is the same event, never a second row.
 * - Mapping-pair rule (`ck_email_delivery_event_mapping_pair`):
 *   `orgId` and `sendRecipientId` are both set or both null; the
 *   unmapped null/null event is accepted (books tenant int test).
 * - Lookup shapes mirror the table indexes: by recipient + occurred,
 *   by org + occurred.
 *
 * FIX — none. No books behaviour is changed here.
 *
 * ABANDON — persistence-only surface, left to parked #72: the table,
 * migrations, the composite org-recipient FK
 * (`email_delivery_events_org_recipient_fk`, #997 — an in-memory
 * store has no recipient table to reference, so tenant pairing is
 * enforced by the mapping-pair rule only), and provider webhook
 * wiring. Books has no route or service writing these rows yet
 * (tenant int test inserts directly), so there is no consumer
 * behaviour to port beyond the contract above.
 *
 * NEW — named divergences, all forced by "no tables" in #117:
 * - `DeliveryEventStore` port + `InMemoryDeliveryEventStore`, the
 *   capture-sink counterpart for delivery events: same-process,
 *   `all()` / `clear()`, no env, no provider SDK. The persisted
 *   adapter lands with #72 behind this same port.
 * - Refusals carry codes + message keys only (auth package pattern:
 *   `packages/auth/src/errors.ts`); core owns no translations.
 *   `VALIDATION_ERROR` is books' global validation code; the two
 *   `DELIVERY_EVENT_*` codes name the books CHECKs above.
 * - Duplicate record returns the existing event with
 *   `duplicate: true` instead of surfacing a unique-index error,
 *   so webhook redelivery is idempotent for callers.
 */

// Provider webhook event types (books SPEC §5.5), verbatim.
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

export const DeliveryEventErrorCode = {
  DELIVERY_EVENT_TYPE_INVALID: "DELIVERY_EVENT_TYPE_INVALID",
  DELIVERY_EVENT_MAPPING_PAIR_INVALID:
    "DELIVERY_EVENT_MAPPING_PAIR_INVALID",
  VALIDATION_ERROR: "VALIDATION_ERROR",
} as const
export type DeliveryEventErrorCode =
  (typeof DeliveryEventErrorCode)[keyof typeof DeliveryEventErrorCode]

// Stable i18n message keys only; the product api intl layer owns
// catalogues and translates messageKey -> msg per request.
export const deliveryEventErrorMessageKey: Record<
  DeliveryEventErrorCode,
  string
> = {
  DELIVERY_EVENT_TYPE_INVALID: "messaging:errors.DELIVERY_EVENT_TYPE_INVALID",
  DELIVERY_EVENT_MAPPING_PAIR_INVALID:
    "messaging:errors.DELIVERY_EVENT_MAPPING_PAIR_INVALID",
  VALIDATION_ERROR: "messaging:errors.VALIDATION_ERROR",
}

/** One provider delivery event, as recorded. Mirrors the books row. */
export interface DeliveryEvent {
  id: string
  /** Null only together with `sendRecipientId` (unmapped event). */
  orgId: string | null
  sendRecipientId: string | null
  provider: string
  providerEventId: string
  type: EmailDeliveryEventType
  occurredAt: Date
  payload: Record<string, unknown>
  createdAt: Date
}

export interface RecordDeliveryEventInput {
  orgId: string | null
  sendRecipientId: string | null
  provider: string
  providerEventId: string
  type: EmailDeliveryEventType
  occurredAt: Date
  payload: Record<string, unknown>
}

export type RecordDeliveryEventResult =
  | { ok: true; event: DeliveryEvent; duplicate: boolean }
  | { ok: false; error: DeliveryEventErrorCode; messageKey: string }

const fail = (
  error: DeliveryEventErrorCode
): RecordDeliveryEventResult => ({
  ok: false,
  error,
  messageKey: deliveryEventErrorMessageKey[error],
})

export interface DeliveryEventStore {
  record(
    input: RecordDeliveryEventInput
  ): Promise<RecordDeliveryEventResult>
  /** Every recorded event, oldest `occurredAt` first. */
  all(): Promise<readonly DeliveryEvent[]>
  byRecipient(
    sendRecipientId: string
  ): Promise<readonly DeliveryEvent[]>
  byOrg(orgId: string): Promise<readonly DeliveryEvent[]>
}

export interface InMemoryDeliveryEventStoreOptions {
  now?: () => Date
  newId?: () => string
}

/**
 * In-memory `DeliveryEventStore`: the capture-mode counterpart of
 * the parked persisted slice (#72). Nothing leaves the process.
 * `resolveMessageSender()` refuses capture in production; a product
 * wiring this store outside tests owns the same decision.
 */
export class InMemoryDeliveryEventStore implements DeliveryEventStore {
  private readonly events: DeliveryEvent[] = []
  private readonly now: () => Date
  private readonly newId: () => string

  constructor(options: InMemoryDeliveryEventStoreOptions = {}) {
    this.now = options.now ?? (() => new Date())
    this.newId = options.newId ?? (() => crypto.randomUUID())
  }

  async record(
    input: RecordDeliveryEventInput
  ): Promise<RecordDeliveryEventResult> {
    if (!EMAIL_DELIVERY_EVENT_TYPES.includes(input.type)) {
      return fail(DeliveryEventErrorCode.DELIVERY_EVENT_TYPE_INVALID)
    }
    if ((input.orgId === null) !== (input.sendRecipientId === null)) {
      return fail(
        DeliveryEventErrorCode.DELIVERY_EVENT_MAPPING_PAIR_INVALID
      )
    }
    if (
      !input.provider.trim() ||
      !input.providerEventId.trim() ||
      !(input.occurredAt instanceof Date) ||
      Number.isNaN(input.occurredAt.getTime()) ||
      typeof input.payload !== "object" ||
      input.payload === null ||
      Array.isArray(input.payload)
    ) {
      return fail(DeliveryEventErrorCode.VALIDATION_ERROR)
    }

    const existing = this.events.find(
      (e) =>
        e.provider === input.provider &&
        e.providerEventId === input.providerEventId
    )
    if (existing) return { ok: true, event: existing, duplicate: true }

    const event: DeliveryEvent = {
      id: this.newId(),
      orgId: input.orgId,
      sendRecipientId: input.sendRecipientId,
      provider: input.provider,
      providerEventId: input.providerEventId,
      type: input.type,
      occurredAt: input.occurredAt,
      payload: input.payload,
      createdAt: this.now(),
    }
    this.events.push(event)
    return { ok: true, event, duplicate: false }
  }

  async all(): Promise<readonly DeliveryEvent[]> {
    return [...this.events].sort(byOccurredAt)
  }

  async byRecipient(
    sendRecipientId: string
  ): Promise<readonly DeliveryEvent[]> {
    return (await this.all()).filter(
      (e) => e.sendRecipientId === sendRecipientId
    )
  }

  async byOrg(orgId: string): Promise<readonly DeliveryEvent[]> {
    return (await this.all()).filter((e) => e.orgId === orgId)
  }

  clear(): void {
    this.events.length = 0
  }
}

function byOccurredAt(a: DeliveryEvent, b: DeliveryEvent): number {
  return (
    a.occurredAt.getTime() - b.occurredAt.getTime() ||
    a.createdAt.getTime() - b.createdAt.getTime()
  )
}
