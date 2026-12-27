import { describe, expect, it } from "vitest"
import type { OutboxEventRecord, SqlExecutor } from "./port.js"
import {
  createPostgresOutboxRelay,
  insertOutbox,
  isOtpEventType,
  OUTBOX_CRASH_EXHAUSTION_REASON,
  OUTBOX_MAX_ATTEMPTS,
} from "./postgres-outbox.js"

// Unit proof for the outbox against a recording fake executor: SQL
// shape, parameter order, validation and relay bookkeeping. The
// transactional atomicity, SKIP LOCKED claim and redelivery
// behaviour itself is proven against real Postgres in
// postgres-outbox.integration.test.ts; a fake cannot prove a lock
// or a rollback.

const NOW = new Date("2026-12-27T00:00:00Z")

function outboxRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "01900000-0000-7000-8000-000000000001",
    aggregate_type: "invoice",
    aggregate_id: "inv-1",
    event_type: "invoice.issued",
    payload: { invoiceId: "inv-1" },
    idempotency_key: "invoice.issued:inv-1",
    status: "pending",
    attempts: 0,
    next_attempt_at: NOW,
    last_error: null,
    created_at: NOW,
    published_at: null,
    ...overrides,
  }
}

function fakeExecutor(results: unknown[][]) {
  const calls: { text: string; params: readonly unknown[] }[] = []
  const executor: SqlExecutor = {
    async query(text, params = []) {
      calls.push({ text, params })
      return { rows: (results.shift() ?? []) as never[] }
    },
  }
  return { executor, calls }
}

const insertWith = (results: unknown[][]) => {
  const fake = fakeExecutor(results)
  const insert = (event: Parameters<typeof insertOutbox>[1]) =>
    insertOutbox(fake.executor, event, {
      now: () => NOW,
      newId: () => "01900000-0000-7000-8000-000000000001",
    })
  return { insert, calls: fake.calls }
}

const validEvent = {
  aggregateType: "invoice",
  aggregateId: "inv-1",
  eventType: "invoice.issued",
  payload: { invoiceId: "inv-1" },
  idempotencyKey: "invoice.issued:inv-1",
}

describe("insertOutbox", () => {
  it("inserts claim-first on the idempotency key and reports created", async () => {
    const { insert, calls } = insertWith([[outboxRow()]])
    const result = await insert(validEvent)
    expect(result.created).toBe(true)
    expect(result.event.status).toBe("pending")
    expect(result.event.publishedAt).toBeNull()
    expect(calls).toHaveLength(1)
    expect(calls[0].text).toContain("insert into jobs_outbox_events")
    expect(calls[0].text).toContain("on conflict (idempotency_key) do nothing")
    expect(calls[0].params[4]).toBe('{"invoiceId":"inv-1"}')
  })

  it("returns the existing event on duplicate key, created=false", async () => {
    const { insert, calls } = insertWith([[], [outboxRow()]])
    const result = await insert(validEvent)
    expect(result.created).toBe(false)
    expect(calls[1].text).toContain("where idempotency_key = $1")
  })

  it("refuses otp event types before any SQL", async () => {
    const { insert, calls } = insertWith([])
    for (const eventType of ["auth.otp.sent", "otp", "OTP-issued", "auth:otp"]) {
      await expect(insert({ ...validEvent, eventType })).rejects.toThrow(/otp/)
    }
    expect(calls).toHaveLength(0)
  })

  it("refuses empty fields, undefined and oversize payloads before any SQL", async () => {
    const { insert, calls } = insertWith([])
    await expect(insert({ ...validEvent, aggregateType: " " })).rejects.toThrow(/aggregateType/)
    await expect(insert({ ...validEvent, aggregateId: "" })).rejects.toThrow(/aggregateId/)
    await expect(insert({ ...validEvent, eventType: "" })).rejects.toThrow(/eventType/)
    await expect(insert({ ...validEvent, idempotencyKey: "" })).rejects.toThrow(/idempotencyKey/)
    await expect(insert({ ...validEvent, payload: undefined })).rejects.toThrow(/payload/)
    await expect(
      insert({ ...validEvent, payload: "a".repeat(70_000) }),
    ).rejects.toThrow(/exceeds 65536 bytes/)
    expect(calls).toHaveLength(0)
  })
})

describe("isOtpEventType", () => {
  it("matches otp as a segment, not as a substring", () => {
    expect(isOtpEventType("auth.otp.sent")).toBe(true)
    expect(isOtpEventType("otp")).toBe(true)
    expect(isOtpEventType("invoice.issued")).toBe(false)
    expect(isOtpEventType("photography.booked")).toBe(false)
  })
})

describe("relayOnce", () => {
  const relayWith = (
    results: unknown[][],
    consumer: (event: OutboxEventRecord) => Promise<void>,
  ) => {
    const fake = fakeExecutor(results)
    const relay = createPostgresOutboxRelay(fake.executor, consumer, {
      now: () => NOW,
      random: () => 1,
    })
    return { relay, calls: fake.calls }
  }

  it("claims SKIP LOCKED oldest-first, delivers, then marks published", async () => {
    const delivered: string[] = []
    const { relay, calls } = relayWith(
      [[], [outboxRow({ attempts: 1 })], [{ id: "e1" }]],
      async (event) => {
        delivered.push(event.idempotencyKey)
        // Mark-published must not have run before acceptance.
        expect(calls).toHaveLength(2)
      },
    )
    const result = await relay.relayOnce()
    expect(result).toEqual({ claimed: 1, published: 1, retried: 0, dead: 0 })
    expect(delivered).toEqual(["invoice.issued:inv-1"])
    expect(calls[1].text).toContain("for update skip locked")
    expect(calls[1].text).toContain("order by created_at, id")
    expect(calls[1].text).toContain("attempts = attempts + 1")
    // Default batch 20, lease 60s.
    expect(calls[1].params).toEqual([NOW, 60, 20, OUTBOX_MAX_ATTEMPTS])
    expect(calls[2].text).toContain("status = 'published', published_at = $3")
    expect(calls[2].text).toContain("status = 'pending' and attempts = $2")
  })

  it("consumer failure schedules backoff retry and does not mark published", async () => {
    const { relay, calls } = relayWith(
      [[], [outboxRow({ attempts: 1 })], [{ id: "e1" }]],
      async () => {
        throw new Error("provider 503")
      },
    )
    const result = await relay.relayOnce()
    expect(result).toEqual({ claimed: 1, published: 0, retried: 1, dead: 0 })
    expect(calls[2].text).not.toContain("published_at")
    expect(calls[2].params[2]).toBe("provider 503")
    expect(calls[2].params[3]).toBe(false)
    // Internal-class bound at attempts=1, jitter pinned to 1:
    // min(2^1 * 30s, 30m) = 60s.
    expect(calls[2].params[4]).toEqual(new Date(NOW.getTime() + 60_000))
  })

  it("dead-letters on the 8th failed attempt with last_error preserved", async () => {
    expect(OUTBOX_MAX_ATTEMPTS).toBe(8)
    const { relay, calls } = relayWith(
      [[], [outboxRow({ attempts: OUTBOX_MAX_ATTEMPTS })], [{ id: "e1" }]],
      async () => {
        throw new Error("still down")
      },
    )
    const result = await relay.relayOnce()
    expect(result).toEqual({ claimed: 1, published: 0, retried: 0, dead: 1 })
    expect(calls[2].params[3]).toBe(true)
    expect(calls[2].params[2]).toBe("still down")
  })

  it("dead-letters an otp row undelivered if it bypassed insertOutbox", async () => {
    let consumerCalls = 0
    const { relay, calls } = relayWith(
      [[], [outboxRow({ attempts: 1, event_type: "auth.otp.sent" })], [{ id: "e1" }]],
      async () => {
        consumerCalls += 1
      },
    )
    const result = await relay.relayOnce()
    expect(result).toEqual({ claimed: 1, published: 0, retried: 0, dead: 1 })
    expect(consumerCalls).toBe(0)
    expect(calls[2].text).toContain("status = 'dead'")
  })

  it("sweeps crash-exhausted rows to dead before claim, consumer never invoked", async () => {
    let consumerCalls = 0
    const { relay, calls } = relayWith([[{ id: "e1" }], []], async () => {
      consumerCalls += 1
    })
    const result = await relay.relayOnce()
    expect(result).toEqual({ claimed: 0, published: 0, retried: 0, dead: 1 })
    expect(consumerCalls).toBe(0)
    // Sweep runs first: pending, at the attempt cap, lease expired.
    expect(calls[0].text).toContain("set status = 'dead', last_error = $3")
    expect(calls[0].text).toContain("attempts >= $2")
    expect(calls[0].text).toContain("next_attempt_at <= $1")
    expect(calls[0].params).toEqual([NOW, OUTBOX_MAX_ATTEMPTS, OUTBOX_CRASH_EXHAUSTION_REASON])
    // Claim itself also refuses rows at the cap.
    expect(calls[1].text).toContain("attempts < $4")
  })

  it("truncates last_error to 4 KB and refuses invalid batch/lease", async () => {
    const { relay, calls } = relayWith(
      [[], [outboxRow({ attempts: 1 })], [{ id: "e1" }]],
      async () => {
        throw new Error("x".repeat(9_000))
      },
    )
    await relay.relayOnce()
    expect((calls[2].params[2] as string).length).toBe(4096)
    await expect(relay.relayOnce({ batchSize: 0 })).rejects.toThrow(/batchSize/)
    await expect(relay.relayOnce({ leaseSeconds: 0 })).rejects.toThrow(/leaseSeconds/)
  })
})
