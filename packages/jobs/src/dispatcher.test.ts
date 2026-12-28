import { describe, expect, it } from "vitest"
import {
  duePeriod,
  runDispatcherOnce,
  scheduledIdempotencyKey,
} from "./dispatcher.js"
import { createPostgresJobsPurge, RETENTION, retentionCutoff } from "./purge.js"
import type {
  EnqueueJobInput,
  FailJobInput,
  JobQueue,
  JobRecord,
  SqlExecutor,
} from "./port.js"
import { createJobRegistry, defineJob } from "./registry.js"

// Unit proof for the dispatcher core against a fake queue: scheduled
// period keys, double-fire idempotency, unknown-type dead-letter,
// validation permanence and metrics. Claim/lease/fencing behaviour
// itself is proven against real Postgres in the integration suites.

const NOW = new Date("2026-12-27T03:00:30Z")

function job(overrides: Partial<JobRecord> = {}): JobRecord {
  return {
    id: "01900000-0000-7000-8000-000000000001",
    type: "purge.jobs",
    payload: { period: "2026-12-27" },
    payloadVersion: 1,
    status: "running",
    runAt: NOW,
    attempts: 1,
    maxAttempts: 5,
    idempotencyKey: "scheduled:purge.jobs:2026-12-27",
    leaseOwner: "worker-1",
    leaseExpiresAt: new Date(NOW.getTime() + 60_000),
    fencingToken: 1,
    lastError: null,
    createdAt: NOW,
    updatedAt: NOW,
    completedAt: null,
    ...overrides,
  }
}

function fakeQueue(claimed: JobRecord[]) {
  const enqueued: EnqueueJobInput[] = []
  const seenKeys = new Set<string>()
  const fails: FailJobInput[] = []
  const completes: string[] = []
  const queue: JobQueue = {
    async enqueue(input) {
      enqueued.push(input)
      const created = !seenKeys.has(input.idempotencyKey)
      seenKeys.add(input.idempotencyKey)
      return { job: job({ type: input.type }), created }
    },
    async claim() {
      return claimed
    },
    async complete(input) {
      completes.push(input.id)
      return job({ id: input.id, status: "succeeded" })
    },
    async fail(input) {
      fails.push(input)
      return job({
        id: input.id,
        status: input.permanent ? "dead" : "pending",
      })
    },
    async heartbeat() {
      return true
    },
    async reclaimExpiredLeases() {
      return []
    },
  }
  return { queue, enqueued, fails, completes }
}

const purgeDefinition = defineJob({
  type: "purge.jobs",
  payloadVersion: 1,
  retryClass: "internal",
  parsePayload: (payload) => {
    if (typeof payload !== "object" || payload === null) {
      throw new Error("payload must be an object")
    }
    return payload as { period: string }
  },
  handler: async () => {},
})

describe("duePeriod", () => {
  it("aligns interval schedules to UTC epoch periods", () => {
    expect(duePeriod({ kind: "interval", everyMinutes: 5 }, NOW)).toBe(
      "2026-12-27T03:00:00.000Z",
    )
    expect(
      duePeriod(
        { kind: "interval", everyMinutes: 15 },
        new Date("2026-12-27T03:14:59Z"),
      ),
    ).toBe("2026-12-27T03:00:00.000Z")
  })

  it("daily schedule is not due before its UTC time and due after", () => {
    const daily = { kind: "daily", hourUtc: 3, minuteUtc: 0 } as const
    expect(duePeriod(daily, new Date("2026-12-27T02:59:59Z"))).toBeNull()
    expect(duePeriod(daily, NOW)).toBe("2026-12-27")
  })
})

describe("runDispatcherOnce", () => {
  it("cron double-fire enqueues one scheduled job per period", async () => {
    const fake = fakeQueue([])
    const registry = createJobRegistry([purgeDefinition])
    const scheduled = [
      {
        definition: purgeDefinition,
        schedule: { kind: "daily", hourUtc: 3, minuteUtc: 0 } as const,
      },
    ]
    const first = await runDispatcherOnce({
      queue: fake.queue,
      registry,
      scheduled,
      workerId: "worker-1",
      now: NOW,
    })
    const second = await runDispatcherOnce({
      queue: fake.queue,
      registry,
      scheduled,
      workerId: "worker-2",
      now: new Date(NOW.getTime() + 30_000),
    })
    expect(first.scheduledEnqueued).toBe(1)
    expect(second.scheduledEnqueued).toBe(0)
    expect(second.scheduledDuplicates).toBe(1)
    expect(fake.enqueued[0]?.idempotencyKey).toBe(
      scheduledIdempotencyKey("purge.jobs", "2026-12-27"),
    )
  })

  it("runs a claimed job through the registry and completes it", async () => {
    const fake = fakeQueue([job()])
    const metrics = await runDispatcherOnce({
      queue: fake.queue,
      registry: createJobRegistry([purgeDefinition]),
      workerId: "worker-1",
      now: NOW,
    })
    expect(metrics.claimed).toBe(1)
    expect(metrics.succeeded).toBe(1)
    expect(fake.completes).toEqual([job().id])
  })

  it("dead-letters unknown type and unknown version permanently", async () => {
    const fake = fakeQueue([
      job({ id: "a", type: "nope.unknown" }),
      job({ id: "b", payloadVersion: 99 }),
    ])
    const metrics = await runDispatcherOnce({
      queue: fake.queue,
      registry: createJobRegistry([purgeDefinition]),
      workerId: "worker-1",
      now: NOW,
    })
    expect(metrics.unknownType).toBe(2)
    expect(metrics.dead).toBe(2)
    expect(fake.fails.every((fail) => fail.permanent)).toBe(true)
  })

  it("payload validation failure is permanent; handler failure retries", async () => {
    const throwing = defineJob({
      type: "purge.jobs",
      payloadVersion: 1,
      retryClass: "internal",
      parsePayload: (payload) => payload as { period: string },
      handler: async () => {
        throw new Error("provider down")
      },
    })
    const badPayload = fakeQueue([job({ payload: "not-an-object" })])
    await runDispatcherOnce({
      queue: badPayload.queue,
      registry: createJobRegistry([purgeDefinition]),
      workerId: "worker-1",
      now: NOW,
    })
    expect(badPayload.fails[0]?.permanent).toBe(true)

    const handlerFails = fakeQueue([job()])
    const metrics = await runDispatcherOnce({
      queue: handlerFails.queue,
      registry: createJobRegistry([throwing]),
      workerId: "worker-1",
      now: NOW,
    })
    expect(handlerFails.fails[0]?.permanent).toBe(false)
    expect(metrics.retried).toBe(1)
  })

  it("registry refuses duplicate types and timeouts above 10 minutes", () => {
    expect(() =>
      createJobRegistry([purgeDefinition, purgeDefinition]),
    ).toThrow(/duplicate job type/)
    expect(() =>
      defineJob({ ...purgeDefinition, timeoutMs: 11 * 60_000 }),
    ).toThrow(/timeoutMs/)
  })
  it("heartbeats every claimed job while the batch runs sequentially (11C0)", async () => {
    const ids = [1, 2, 3].map(
      (n) => `01900000-0000-7000-8000-00000000000${n}`,
    )
    const fake = fakeQueue(ids.map((id) => job({ id })))
    const heartbeated: string[] = []
    fake.queue.heartbeat = async (input) => {
      heartbeated.push(input.id)
      return true
    }
    const slow = defineJob({
      ...purgeDefinition,
      handler: () =>
        new Promise<void>((resolve) => setTimeout(resolve, 30)),
    })
    const metrics = await runDispatcherOnce({
      queue: fake.queue,
      registry: createJobRegistry([slow]),
      workerId: "worker-1",
      heartbeatMs: 5,
      now: NOW,
    })
    expect(metrics.succeeded).toBe(3)
    // Waiting jobs (2 and 3) were heartbeated before their handler
    // ran, not only the running job: their leases cannot expire
    // under the sequential batch.
    for (const id of ids) expect(heartbeated).toContain(id)
  })

  it("surfaces heartbeat failures instead of swallowing them (11C0)", async () => {
    const fake = fakeQueue([job()])
    fake.queue.heartbeat = async () => {
      throw new Error("connection reset")
    }
    const errors: string[] = []
    const slow = defineJob({
      ...purgeDefinition,
      handler: () =>
        new Promise<void>((resolve) => setTimeout(resolve, 20)),
    })
    const metrics = await runDispatcherOnce({
      queue: fake.queue,
      registry: createJobRegistry([slow]),
      workerId: "worker-1",
      heartbeatMs: 5,
      now: NOW,
      onHeartbeatError: (failed, error) =>
        errors.push(`${failed.id}:${(error as Error).message}`),
    })
    expect(metrics.succeeded).toBe(1)
    expect(errors.length).toBeGreaterThan(0)
    expect(errors[0]).toContain("connection reset")
  })
})


describe("retention purge", () => {
  it("deletes only jobs/outbox rows strictly older than each cutoff", async () => {
    const calls: { text: string; params: readonly unknown[] }[] = []
    const executor: SqlExecutor = {
      async query(text, params = []) {
        calls.push({ text, params })
        return { rows: [{ id: "x" }] as never[] }
      },
    }
    const result = await createPostgresJobsPurge(executor).purgeOnce(NOW)
    expect(result).toEqual({
      succeededJobsDeleted: 1,
      deadJobsDeleted: 1,
      publishedOutboxDeleted: 1,
    })
    expect(calls).toHaveLength(3)
    for (const call of calls) {
      expect(call.text).not.toMatch(/audit/)
      expect(call.text).toMatch(/< \$1/)
    }
    expect(calls[0]?.params[0]).toEqual(
      retentionCutoff(NOW, RETENTION.succeededJobsDays),
    )
    expect(calls[1]?.params[0]).toEqual(
      retentionCutoff(NOW, RETENTION.deadJobsDays),
    )
    expect(calls[2]?.params[0]).toEqual(
      retentionCutoff(NOW, RETENTION.publishedOutboxDays),
    )
  })
})
