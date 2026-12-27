import { describe, expect, it } from "vitest"
import { createPostgresJobQueue } from "./postgres-job-queue.js"
import type { SqlExecutor } from "./port.js"
import { retryDelayBoundMs, retryDelayMs } from "./retry.js"
import { uuidv7 } from "./uuidv7.js"

// Unit proof for the queue core against a recording fake executor:
// SQL shape, parameter order and validation. The concurrency,
// SKIP LOCKED and fencing behaviour itself is proven against real
// Postgres in postgres-job-queue.integration.test.ts; a fake cannot
// prove a lock.

const NOW = new Date("2026-12-27T00:00:00Z")

function jobRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "01900000-0000-7000-8000-000000000001",
    type: "purge.tombstones",
    payload: { date: "2026-12-27" },
    payload_version: 1,
    status: "pending",
    run_at: NOW,
    attempts: 0,
    max_attempts: 5,
    idempotency_key: "purge:tombstones:2026-12-27",
    lease_owner: null,
    lease_expires_at: null,
    fencing_token: 0,
    last_error: null,
    created_at: NOW,
    updated_at: NOW,
    completed_at: null,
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

const queueWith = (results: unknown[][]) => {
  const fake = fakeExecutor(results)
  const queue = createPostgresJobQueue(fake.executor, {
    now: () => NOW,
    newId: () => "01900000-0000-7000-8000-000000000001",
    random: () => 0.5,
  })
  return { queue, calls: fake.calls }
}

describe("enqueue", () => {
  it("inserts claim-first on the idempotency key and reports created", async () => {
    const { queue, calls } = queueWith([[jobRow()]])
    const result = await queue.enqueue({
      retryClass: "internal",
      type: "purge.tombstones",
      payload: { date: "2026-12-27" },
      idempotencyKey: "purge:tombstones:2026-12-27",
    })
    expect(result.created).toBe(true)
    expect(result.job.idempotencyKey).toBe("purge:tombstones:2026-12-27")
    expect(calls).toHaveLength(1)
    expect(calls[0].text).toContain(
      "on conflict (idempotency_key) where idempotency_key is not null do nothing",
    )
    expect(calls[0].params[2]).toBe('{"date":"2026-12-27"}')
  })

  it("returns the existing job on duplicate key, created=false", async () => {
    const { queue, calls } = queueWith([[], [jobRow()]])
    const result = await queue.enqueue({
      retryClass: "internal",
      type: "purge.tombstones",
      payload: { date: "2026-12-27" },
      idempotencyKey: "purge:tombstones:2026-12-27",
    })
    expect(result.created).toBe(false)
    expect(calls[1].text).toContain("where idempotency_key = $1")
  })

  it("refuses oversize payloads, empty type/key and undefined payload before any SQL", async () => {
    const { queue, calls } = queueWith([])
    await expect(
      queue.enqueue({ retryClass: "internal", type: "x", payload: "a".repeat(70_000), idempotencyKey: "k" }),
    ).rejects.toThrow(/exceeds 65536 bytes/)
    await expect(
      queue.enqueue({ retryClass: "internal", type: " ", payload: null, idempotencyKey: "k" }),
    ).rejects.toThrow(/type/)
    await expect(
      queue.enqueue({ retryClass: "internal", type: "x", payload: null, idempotencyKey: "" }),
    ).rejects.toThrow(/idempotencyKey/)
    await expect(
      queue.enqueue({ retryClass: "internal", type: "x", payload: undefined, idempotencyKey: "k" }),
    ).rejects.toThrow(/payload/)
    expect(calls).toHaveLength(0)
  })

  it("defaults maxAttempts to the retry-class cap (billing 8, not 5)", async () => {
    const { queue, calls } = queueWith([[jobRow({ max_attempts: 8 })]])
    await queue.enqueue({
      retryClass: "billing-reconciliation",
      type: "dunning",
      payload: {},
      idempotencyKey: "dunning:1",
    })
    expect(calls[0].params[5]).toBe(8)
  })

  it("refuses maxAttempts above the class cap and a missing/invalid class", async () => {
    const { queue, calls } = queueWith([])
    await expect(
      queue.enqueue({
        retryClass: "transient-external",
        type: "x",
        payload: null,
        idempotencyKey: "k",
        maxAttempts: 6,
      }),
    ).rejects.toThrow(/exceeds the transient-external cap 5/)
    await expect(
      queue.enqueue({
        // @ts-expect-error retryClass is mandatory, no silent default
        retryClass: undefined,
        type: "x",
        payload: null,
        idempotencyKey: "k",
      }),
    ).rejects.toThrow(/retryClass/)
    await expect(
      queue.enqueue({ retryClass: "internal", type: "x", payload: () => 1, idempotencyKey: "k" }),
    ).rejects.toThrow(/payload/)
    expect(calls).toHaveLength(0)
  })
})

describe("claim", () => {
  it("claims in one SKIP LOCKED statement, ordered by run_at, id, with lease + fencing", async () => {
    const { queue, calls } = queueWith([[jobRow({ status: "running", attempts: 1, fencing_token: 1 })]])
    const claimed = await queue.claim({ workerId: "worker-1" })
    expect(claimed).toHaveLength(1)
    expect(claimed[0].fencingToken).toBe(1)
    const sql = calls[0].text
    expect(sql).toContain("for update skip locked")
    expect(sql).toContain("order by run_at, id")
    expect(sql).toContain("fencing_token = fencing_token + 1")
    expect(sql).toContain("attempts = attempts + 1")
    // Default batch 20, lease 60s (#140 decision 3).
    expect(calls[0].params).toEqual(["worker-1", NOW, 60, 20])
  })
})

describe("complete / fail / heartbeat fencing", () => {
  it("complete matches id + running + fencing token, null on stale token", async () => {
    const { queue, calls } = queueWith([[jobRow({ status: "succeeded" })], []])
    const done = await queue.complete({ id: "j1", fencingToken: 3 })
    expect(done?.status).toBe("succeeded")
    expect(calls[0].text).toContain("status = 'running' and fencing_token = $2")
    expect(await queue.complete({ id: "j1", fencingToken: 2 })).toBeNull()
  })

  it("fail passes the retry-class policy and jitter into one guarded update", async () => {
    const { queue, calls } = queueWith([[jobRow({ status: "pending", attempts: 1 })]])
    const failed = await queue.fail({
      id: "j1",
      fencingToken: 1,
      error: "provider 503",
      retryClass: "billing-reconciliation",
    })
    expect(failed?.status).toBe("pending")
    expect(calls[0].text).toContain("attempts >= max_attempts")
    expect(calls[0].text).toContain("least(power(2, attempts) * $6, $7) * $8")
    // billing-reconciliation: base 5s, cap 1h; jitter pinned at 0.5.
    expect(calls[0].params.slice(5)).toEqual([5_000, 3_600_000, 0.5])
  })

  it("fail truncates last_error to 4 KB and forwards the permanent flag", async () => {
    const { queue, calls } = queueWith([[jobRow({ status: "dead" })]])
    await queue.fail({ id: "j1", fencingToken: 1, error: "x".repeat(9_000), retryClass: "internal", permanent: true })
    expect((calls[0].params[2] as string).length).toBe(4096)
    expect(calls[0].params[3]).toBe(true)
  })

  it("heartbeat extends only under the fencing token", async () => {
    const { queue, calls } = queueWith([[{ id: "j1" }], []])
    expect(await queue.heartbeat({ id: "j1", fencingToken: 1 })).toBe(true)
    expect(calls[0].params).toEqual(["j1", 1, NOW, 60])
    expect(await queue.heartbeat({ id: "j1", fencingToken: 0 })).toBe(false)
  })

  it("reclaim dead-letters second consecutive crash as poison, exhausted otherwise", async () => {
    const { queue, calls } = queueWith([[{ id: "j1" }, { id: "j2" }]])
    expect(await queue.reclaimExpiredLeases(NOW)).toEqual(["j1", "j2"])
    expect(calls[0].text).toContain("lease_expires_at <= $1")
    expect(calls[0].text).toContain("last_error like $2 || '%' or attempts >= max_attempts")
    expect(calls[0].params[1]).toContain("worker presumed crashed (1 of 2")
    expect(calls[0].params[2]).toContain("poison: worker crashed twice")
  })
})

describe("retry classes (#140 decision 4)", () => {
  it("bounds follow min(2^attempts * base, cap) per class", () => {
    expect(retryDelayBoundMs("transient-external", 1)).toBe(10_000)
    expect(retryDelayBoundMs("transient-external", 20)).toBe(15 * 60_000)
    expect(retryDelayBoundMs("billing-reconciliation", 20)).toBe(60 * 60_000)
    expect(retryDelayBoundMs("internal", 1)).toBe(60_000)
    expect(retryDelayBoundMs("internal", 20)).toBe(30 * 60_000)
  })

  it("full jitter stays inside [0, bound]", () => {
    expect(retryDelayMs("internal", 2, () => 0)).toBe(0)
    expect(retryDelayMs("internal", 2, () => 0.999)).toBeLessThanOrEqual(
      retryDelayBoundMs("internal", 2),
    )
  })
})

describe("uuidv7", () => {
  it("is version 7, variant 10xx, and time-ordered", () => {
    const a = uuidv7(new Date("2026-12-27T00:00:00Z"))
    const b = uuidv7(new Date("2026-12-27T00:00:01Z"))
    expect(a[14]).toBe("7")
    expect("89ab").toContain(a[19])
    expect(a < b).toBe(true)
  })
})
