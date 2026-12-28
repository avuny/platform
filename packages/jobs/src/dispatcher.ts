import type {
  JobQueue,
  JobRecord,
  OutboxRelay,
  RelayOutboxResult,
} from "./port.js"
import {
  DEFAULT_HANDLER_TIMEOUT_MS,
  type ErasedJobDefinition,
  type JobRegistry,
} from "./registry.js"

/**
 * Cron dispatcher core (#140 decision 7, slice 11C).
 *
 * One pass, in decision-7 order: (a) enqueue due scheduled jobs with
 * a per-period idempotency key, so a double-firing cron enqueues
 * once per period; (b) reclaim expired leases; (c) claim a batch and
 * run each job through the typed registry; (d) relay the outbox.
 *
 * This is the transport-free core: the Workers Cron Trigger entry and
 * the authenticated internal invoke endpoint are product composition
 * (they own env, secrets and the executor), and the 11C0 Workers
 * shape spike gates how handlers execute inside a cron invocation.
 * Nothing here reads env or holds a provider SDK. No job logic runs
 * in request handlers and nothing here uses `setTimeout` to schedule
 * work — the only timers are the per-handler timeout and the lease
 * heartbeat for a job already claimed.
 */

export type JobSchedule =
  | {
      kind: "interval"
      /** Every N minutes, aligned to the UTC epoch (decision 8). */
      everyMinutes: number
    }
  | {
      kind: "daily"
      /** UTC hour/minute (decision 8: all times UTC in code). */
      hourUtc: number
      minuteUtc: number
    }

export interface ScheduledJob {
  definition: ErasedJobDefinition
  schedule: JobSchedule
  /** Payload for the period; defaults to `{ period }`. */
  payloadForPeriod?: (period: string) => unknown
}

export interface DispatcherMetrics {
  scheduledEnqueued: number
  scheduledDuplicates: number
  leasesReclaimed: number
  claimed: number
  succeeded: number
  retried: number
  dead: number
  /** Claimed jobs whose type/version is not in the registry. */
  unknownType: number
  relay: RelayOutboxResult | null
}

export interface RunDispatcherInput {
  queue: JobQueue
  registry: JobRegistry
  scheduled?: readonly ScheduledJob[]
  relay?: OutboxRelay
  workerId: string
  batchSize?: number
  leaseSeconds?: number
  /** Heartbeat cadence for long handlers; default 20s (decision 3). */
  heartbeatMs?: number
  now?: Date
  /** Structured counters per pass (decision 8 metrics, slice 11C). */
  onMetrics?: (metrics: DispatcherMetrics) => void
  /**
   * A heartbeat write failed: the lease may expire and the job be
   * reclaimed while this pass still holds it; fencing rejects this
   * pass's completion, so the effect is a duplicate run, never a
   * lost or double-completed job. Surfaced, never swallowed silently
   * (11C0 spike: heartbeat failure behaviour).
   */
  onHeartbeatError?: (job: JobRecord, error: unknown) => void
}

const pad = (value: number): string => String(value).padStart(2, "0")

/**
 * The period a schedule is due in at `now`, or null when not due.
 * Interval schedules are due in the period containing `now`; daily
 * schedules are due once the UTC time is reached that day. The
 * period string is the idempotency-key suffix, so any number of
 * dispatcher passes inside one period enqueue exactly one job.
 */
export function duePeriod(schedule: JobSchedule, now: Date): string | null {
  if (schedule.kind === "interval") {
    if (!Number.isInteger(schedule.everyMinutes) || schedule.everyMinutes < 1) {
      throw new Error("interval schedule everyMinutes must be a positive integer")
    }
    const periodMs = schedule.everyMinutes * 60_000
    const start = new Date(Math.floor(now.getTime() / periodMs) * periodMs)
    return start.toISOString()
  }
  const dueAt = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
    schedule.hourUtc,
    schedule.minuteUtc,
  )
  if (now.getTime() < dueAt) return null
  return `${now.getUTCFullYear()}-${pad(now.getUTCMonth() + 1)}-${pad(now.getUTCDate())}`
}

export function scheduledIdempotencyKey(type: string, period: string): string {
  return `scheduled:${type}:${period}`
}

class HandlerTimeoutError extends Error {}
class PayloadValidationError extends Error {}

async function runHandler(
  input: RunDispatcherInput,
  definition: ErasedJobDefinition,
  job: JobRecord,
): Promise<void> {
  let payload: unknown
  try {
    payload = definition.parsePayload(job.payload)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    throw new PayloadValidationError(`payload validation: ${message}`)
  }
  const timeoutMs = definition.timeoutMs ?? DEFAULT_HANDLER_TIMEOUT_MS
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([
      definition.handler(payload, job),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(
          () =>
            reject(
              new HandlerTimeoutError(
                `handler ${definition.type} exceeded timeout ${timeoutMs}ms`,
              ),
            ),
          timeoutMs,
        )
      }),
    ])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

export async function runDispatcherOnce(
  input: RunDispatcherInput,
): Promise<DispatcherMetrics> {
  const now = input.now ?? new Date()
  const metrics: DispatcherMetrics = {
    scheduledEnqueued: 0,
    scheduledDuplicates: 0,
    leasesReclaimed: 0,
    claimed: 0,
    succeeded: 0,
    retried: 0,
    dead: 0,
    unknownType: 0,
    relay: null,
  }

  // (a) Enqueue due scheduled jobs; the period key makes a
  // double-firing cron a no-op returning the existing job.
  for (const scheduled of input.scheduled ?? []) {
    const period = duePeriod(scheduled.schedule, now)
    if (period === null) continue
    const { definition } = scheduled
    const result = await input.queue.enqueue({
      type: definition.type,
      payload: scheduled.payloadForPeriod?.(period) ?? { period },
      payloadVersion: definition.payloadVersion,
      idempotencyKey: scheduledIdempotencyKey(definition.type, period),
      retryClass: definition.retryClass,
      maxAttempts: definition.maxAttempts,
      runAt: now,
    })
    if (result.created) metrics.scheduledEnqueued += 1
    else metrics.scheduledDuplicates += 1
  }

  // (b) Reclaim expired leases before claiming (decision 7).
  metrics.leasesReclaimed = (await input.queue.reclaimExpiredLeases(now)).length

  // (c) Claim and run one batch. Jobs run sequentially inside the
  // pass: batch 20 under a 60s lease is the shape the 11C0 spike
  // measured (CPU/wall in that PR); parallelism is a later decision.
  const claimed = await input.queue.claim({
    workerId: input.workerId,
    batchSize: input.batchSize,
    leaseSeconds: input.leaseSeconds,
    now,
  })
  metrics.claimed = claimed.length
  // Heartbeat every claimed job, not only the one currently running
  // (11C0 spike finding): the batch is claimed under one 60s lease
  // and runs sequentially, so job N waits for N-1 handlers; a
  // heartbeat covering only the running job lets waiting leases
  // expire and the next pass reclaim jobs this pass is about to run.
  const heartbeatMs = input.heartbeatMs ?? 20_000
  const unsettled = new Set(claimed.map((job) => job.id))
  let heartbeat: ReturnType<typeof setInterval> | undefined
  if (heartbeatMs > 0 && claimed.length > 0) {
    heartbeat = setInterval(() => {
      for (const job of claimed) {
        if (!unsettled.has(job.id)) continue
        void input.queue
          .heartbeat({
            id: job.id,
            fencingToken: job.fencingToken,
            leaseSeconds: input.leaseSeconds,
          })
          .catch((error: unknown) => input.onHeartbeatError?.(job, error))
      }
    }, heartbeatMs)
  }
  try {
    for (const job of claimed) {
      const definition = input.registry.get(job.type)
      if (!definition || definition.payloadVersion !== job.payloadVersion) {
        // Unknown type/version dead-letters immediately with reason,
        // never crashes the loop (decision 6).
        metrics.unknownType += 1
        const failed = await input.queue.fail({
          id: job.id,
          fencingToken: job.fencingToken,
          error: !definition
            ? `unknown job type: ${job.type}`
            : `unknown payload version ${job.payloadVersion} for ${job.type} (registry has ${definition.payloadVersion})`,
          retryClass: definition?.retryClass ?? "internal",
          permanent: true,
          now,
        })
        if (failed?.status === "dead") metrics.dead += 1
        unsettled.delete(job.id)
        continue
      }
      try {
        await runHandler(input, definition, job)
        const completed = await input.queue.complete({
          id: job.id,
          fencingToken: job.fencingToken,
          now,
        })
        if (completed) metrics.succeeded += 1
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        // A payload-validation throw is permanent (decision 4); it
        // surfaces from parsePayload before the handler runs. Handler
        // and timeout failures retry per the definition's class.
        const permanent = error instanceof PayloadValidationError
        const failed = await input.queue.fail({
          id: job.id,
          fencingToken: job.fencingToken,
          error: message,
          retryClass: definition.retryClass,
          permanent,
          now,
        })
        if (failed?.status === "dead") metrics.dead += 1
        else if (failed) metrics.retried += 1
      }
      unsettled.delete(job.id)
    }
  } finally {
    if (heartbeat) clearInterval(heartbeat)
  }

  // (d) Relay the outbox (every minute per decision 8; the cadence
  // belongs to the cron entry that calls this pass).
  if (input.relay) {
    metrics.relay = await input.relay.relayOnce({ now })
  }

  input.onMetrics?.(metrics)
  return metrics
}
