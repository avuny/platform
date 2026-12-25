import { describe, expect, it } from "vitest"
import {
  EMAIL_DELIVERY_EVENT_TYPES,
  InMemoryDeliveryEventStore,
  type RecordDeliveryEventInput,
} from "./delivery-events.js"

const base: RecordDeliveryEventInput = {
  orgId: "org-1",
  sendRecipientId: "recipient-1",
  provider: "resend",
  providerEventId: "evt-1",
  type: "DELIVERED",
  occurredAt: new Date("2026-12-25T09:00:00Z"),
  payload: { ok: true },
}

function store() {
  let n = 0
  return new InMemoryDeliveryEventStore({
    now: () => new Date("2026-12-25T09:01:00Z"),
    newId: () => `id-${++n}`,
  })
}

describe("delivery-event contract", () => {
  it("carries the books vocabulary verbatim (SPEC §5.5)", () => {
    expect(EMAIL_DELIVERY_EVENT_TYPES).toEqual([
      "DELIVERED",
      "BOUNCED",
      "COMPLAINED",
      "OPENED",
      "CLICKED",
      "UNSUBSCRIBED",
    ])
  })

  it("records and lists by recipient and org, occurredAt order", async () => {
    const s = store()
    const later = await s.record({
      ...base,
      providerEventId: "evt-2",
      type: "OPENED",
      occurredAt: new Date("2026-12-25T10:00:00Z"),
    })
    const first = await s.record(base)
    expect(first).toMatchObject({ ok: true, duplicate: false })
    expect(later.ok && later.event.id).toBe("id-1")
    expect((await s.all()).map((e) => e.providerEventId)).toEqual([
      "evt-1",
      "evt-2",
    ])
    expect(
      (await s.byRecipient("recipient-1")).map((e) => e.type)
    ).toEqual(["DELIVERED", "OPENED"])
    expect(await s.byOrg("org-1")).toHaveLength(2)
    expect(await s.byOrg("org-other")).toEqual([])
  })

  it("redelivered (provider, providerEventId) is idempotent", async () => {
    const s = store()
    await s.record(base)
    const again = await s.record({ ...base, type: "BOUNCED" })
    expect(again).toMatchObject({ ok: true, duplicate: true })
    expect(again.ok && again.event.type).toBe("DELIVERED")
    expect(await s.all()).toHaveLength(1)
    // Same event id under another provider is a different event.
    const other = await s.record({ ...base, provider: "other" })
    expect(other).toMatchObject({ ok: true, duplicate: false })
  })

  it("accepts the unmapped null/null event (books tenant test)", async () => {
    const s = store()
    const r = await s.record({
      ...base,
      orgId: null,
      sendRecipientId: null,
    })
    expect(r).toMatchObject({ ok: true, duplicate: false })
  })

  it("refuses a half-mapped pair with code + message key", async () => {
    const s = store()
    for (const input of [
      { ...base, sendRecipientId: null },
      { ...base, orgId: null },
    ]) {
      expect(await s.record(input)).toEqual({
        ok: false,
        error: "DELIVERY_EVENT_MAPPING_PAIR_INVALID",
        messageKey: "messaging:errors.DELIVERY_EVENT_MAPPING_PAIR_INVALID",
      })
    }
    expect(await s.all()).toEqual([])
  })

  it("refuses an unknown type and malformed shape", async () => {
    const s = store()
    expect(
      await s.record({
        ...base,
        type: "SENT" as RecordDeliveryEventInput["type"],
      })
    ).toEqual({
      ok: false,
      error: "DELIVERY_EVENT_TYPE_INVALID",
      messageKey: "messaging:errors.DELIVERY_EVENT_TYPE_INVALID",
    })
    for (const input of [
      { ...base, provider: " " },
      { ...base, providerEventId: "" },
      { ...base, occurredAt: new Date("not-a-date") },
      {
        ...base,
        payload: [] as unknown as Record<string, unknown>,
      },
    ]) {
      expect(await s.record(input)).toEqual({
        ok: false,
        error: "VALIDATION_ERROR",
        messageKey: "messaging:errors.VALIDATION_ERROR",
      })
    }
    expect(await s.all()).toEqual([])
  })

  it("clear empties the store (capture-sink parity)", async () => {
    const s = store()
    await s.record(base)
    s.clear()
    expect(await s.all()).toEqual([])
    const r = await s.record(base)
    expect(r).toMatchObject({ ok: true, duplicate: false })
  })
})
