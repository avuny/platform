import type {
  InsertOutboxEventInput,
  InsertOutboxResult,
  OutboxConsumer,
  OutboxEventRecord,
  OutboxRelay,
  RelayOutboxInput,
  RelayOutboxResult,
  SqlExecutor,
} from "./port.js"
import { MAX_ERROR_CHARS, MAX_PAYLOAD_BYTES } from "./postgres-job-queue.js"
import { retryDelayMs } from "./retry.js"
import { uuidv7 } from "./uuidv7.js"

/**
 * Transactional outbox (#140 slice 11B, design decisions 2 + 9).
 *
 * Business code inserts the event in the same transaction as the
 * state change — never publish-then-commit, never
 * commit-then-publish — and the relay delivers it at-least-once.
 * `published_at` is marked only after the consumer accepts, so a
 * relay crash between delivery and mark redelivers; the consumer
 * deduplicates on `idempotencyKey`, which makes the effect
 * exactly-once. OTP codes never enter the outbox (it would store
 * plaintext codes): `otp` event types are refused at insert and
 * dead-lettered undelivered if a row bypasses the helper.
 *
 * Books characterisation (#140 prep, 8074167877): books has no
 * server transactional outbox. Its only outbox is the mobile
 * client sync queue (`apps/mobile/src/lib/db/outbox.ts`, re-exported
 * from `@avuny/sync`), a different mechanism that must not be
 * conflated with this one. The shapes reused from books/slice 1 are
 * claim-first idempotency keys and the `FOR UPDATE SKIP LOCKED`
 * row claim. The table, relay and dedupe contract are new surface
 * named in #140.
 */

/** Dead-letter threshold for outbox delivery (#140 decision 9). */
export const OUTBOX_MAX_ATTEMPTS = 8
/**
 * `last_error` marker when the relay dead-letters an event whose
 * final attempt produced no recorded outcome: the consumer crashed
 * or hung (or the outcome update was lost) on every attempt, so
 * the failure path never ran. Mirrors slice 1's poison marker.
 */
export const OUTBOX_CRASH_EXHAUSTION_REASON =
  "crash-exhausted: final attempt produced no recorded outcome (consumer crashed, hung, or outcome update lost)"
/** Default relay batch, matching the job claim batch (decision 3). */
export const DEFAULT_RELAY_BATCH_SIZE = 20
/**
 * Default claim visibility window. Claiming pushes
 * `next_attempt_at` this far out, so a crashed relay's events
 * become claimable again after it — and a consumer slower than
 * the window may be redelivered concurrently, which the dedupe
 * contract covers. Raise it for slow consumers.
 */
export const DEFAULT_RELAY_LEASE_SECONDS = 60

/**
 * True when any dot/dash/underscore/colon-separated segment of the
 * event type is `otp` (case-insensitive), e.g. `auth.otp.sent`.
 * Substring matches inside a segment (`photography`) do not count.
 */
export function isOtpEventType(eventType: string): boolean {
  return eventType
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .includes("otp")
}

interface OutboxRow {
  id: string
  aggregate_type: string
  aggregate_id: string
  event_type: string
  payload: unknown
  idempotency_key: string
  status: OutboxEventRecord["status"]
  attempts: number
  next_attempt_at: Date | string
  last_error: string | null
  created_at: Date | string
  published_at: Date | string | null
}

const toDate = (value: Date | string): Date =>
  value instanceof Date ? value : new Date(value)
const toDateOrNull = (value: Date | string | null): Date | null =>
  value === null ? null : toDate(value)

function toOutboxRecord(row: OutboxRow): OutboxEventRecord {
  return {
    id: row.id,
    aggregateType: row.aggregate_type,
    aggregateId: row.aggregate_id,
    eventType: row.event_type,
    payload: row.payload,
    idempotencyKey: row.idempotency_key,
    status: row.status,
    attempts: row.attempts,
    nextAttemptAt: toDate(row.next_attempt_at),
    lastError: row.last_error,
    createdAt: toDate(row.created_at),
    publishedAt: toDateOrNull(row.published_at),
  }
}

function requireNonEmpty(value: string, field: string): string {
  const trimmed = value.trim()
  if (!trimmed) throw new Error(`jobs: ${field} must be a non-empty string`)
  return trimmed
}

function requirePositiveInteger(value: number, field: string): number {
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`jobs: ${field} must be a positive integer`)
  }
  return value
}

export interface InsertOutboxOptions {
  /** Injectable clock/id for tests; production defaults are real. */
  now?: () => Date
  newId?: () => string
}

/**
 * Inserts one outbox event inside the caller's transaction.
 *
 * `tx` must be the transaction client that also carries the
 * business write, so the event commits or rolls back with it;
 * passing a pool defeats the outbox and is a caller bug this
 * helper cannot detect. Duplicate `idempotencyKey` is a no-op
 * returning the existing event (claim-first, like enqueue).
 * Refuses `otp` event types before any SQL runs.
 */
export async function insertOutbox(
  tx: SqlExecutor,
  event: InsertOutboxEventInput,
  options: InsertOutboxOptions = {},
): Promise<InsertOutboxResult> {
  const aggregateType = requireNonEmpty(event.aggregateType, "aggregateType")
  const aggregateId = requireNonEmpty(event.aggregateId, "aggregateId")
  const eventType = requireNonEmpty(event.eventType, "eventType")
  const idempotencyKey = requireNonEmpty(event.idempotencyKey, "idempotencyKey")
  if (isOtpEventType(eventType)) {
    throw new Error(
      `jobs: otp event types are refused in the outbox (${eventType}); OTP codes never enter the outbox`,
    )
  }
  if (event.payload === undefined) {
    throw new Error("jobs: payload must be a JSON value (use null for none)")
  }
  const payloadJson = JSON.stringify(event.payload)
  if (payloadJson === undefined) {
    throw new Error("jobs: payload must be a JSON value (use null for none)")
  }
  if (new TextEncoder().encode(payloadJson).length > MAX_PAYLOAD_BYTES) {
    throw new Error(
      `jobs: payload exceeds ${MAX_PAYLOAD_BYTES} bytes; reference row ids instead`,
    )
  }
  const at = (options.now ?? (() => new Date()))()
  const newId = options.newId ?? (() => uuidv7())
  const inserted = await tx.query<OutboxRow>(
    `insert into jobs_outbox_events
       (id, aggregate_type, aggregate_id, event_type, payload,
        idempotency_key, status, attempts, next_attempt_at, created_at)
     values ($1, $2, $3, $4, $5::jsonb, $6, 'pending', 0, $7, $7)
     on conflict (idempotency_key) do nothing
     returning *`,
    [newId(), aggregateType, aggregateId, eventType, payloadJson, idempotencyKey, at],
  )
  if (inserted.rows[0]) {
    return { event: toOutboxRecord(inserted.rows[0]), created: true }
  }
  const existing = await tx.query<OutboxRow>(
    `select * from jobs_outbox_events where idempotency_key = $1`,
    [idempotencyKey],
  )
  if (!existing.rows[0]) {
    throw new Error("jobs: outbox insert conflicted but no existing event was found")
  }
  return { event: toOutboxRecord(existing.rows[0]), created: false }
}

export interface PostgresOutboxRelayOptions {
  /** Injectable clock/random for tests; production defaults are real. */
  now?: () => Date
  random?: () => number
}

/**
 * Postgres relay behind the `OutboxRelay` port. The executor is a
 * pool supplied by the composition root (the dispatcher slice
 * schedules `relayOnce` every minute; no cron code here). Reads no
 * env, holds no provider SDK: the consumer is the product's
 * delivery function (job enqueue or provider call).
 */
export function createPostgresOutboxRelay(
  executor: SqlExecutor,
  consumer: OutboxConsumer,
  options: PostgresOutboxRelayOptions = {},
): OutboxRelay {
  const now = options.now ?? (() => new Date())
  const random = options.random ?? Math.random

  return {
    async relayOnce(input: RelayOutboxInput = {}): Promise<RelayOutboxResult> {
      const batchSize = requirePositiveInteger(
        input.batchSize ?? DEFAULT_RELAY_BATCH_SIZE,
        "batchSize",
      )
      const leaseSeconds = requirePositiveInteger(
        input.leaseSeconds ?? DEFAULT_RELAY_LEASE_SECONDS,
        "leaseSeconds",
      )
      const at = input.now ?? now()
      // Dead-letter sweep before claim: a pending row already at
      // the attempt cap whose lease has expired means the final
      // attempt produced no recorded outcome — the consumer
      // crashed or hung, or the outcome update was lost — so the
      // failure path that dead-letters a throwing consumer never
      // ran. Without this sweep such a row would be reclaimed and
      // the consumer invoked without bound (decision 9: after 8
      // attempts the event is dead). Tradeoff, named: a
      // slow-but-alive final attempt still running past its lease
      // is dead-lettered under it; its outcome update then matches
      // no pending row, and the dedupe / operator-replay contract
      // covers the effect. Raise the lease for slow consumers.
      const { rows: swept } = await executor.query<{ id: string }>(
        `update jobs_outbox_events
         set status = 'dead', last_error = $3
         where status = 'pending'
           and attempts >= $2
           and next_attempt_at <= $1
         returning id`,
        [at, OUTBOX_MAX_ATTEMPTS, OUTBOX_CRASH_EXHAUSTION_REASON],
      )
      // Claim in one statement: SKIP LOCKED keeps concurrent relays
      // disjoint, attempts increments at claim, and
      // next_attempt_at doubles as the visibility lease — a crashed
      // relay's rows are claimable again once it passes. The
      // attempts cap in the claim predicate is the belt to the
      // sweep's braces: the consumer is invoked at most
      // OUTBOX_MAX_ATTEMPTS times however the row got there.
      // Oldest first (created_at, id).
      const { rows: claimed } = await executor.query<OutboxRow>(
        `with claimed as (
           update jobs_outbox_events
           set attempts = attempts + 1,
               next_attempt_at = $1::timestamptz + ($2 * interval '1 second')
           where id in (
             select id from jobs_outbox_events
             where status = 'pending' and next_attempt_at <= $1
               and attempts < $4
             order by created_at, id
             limit $3
             for update skip locked
           )
           returning *
         )
         select * from claimed order by created_at, id`,
        [at, leaseSeconds, batchSize, OUTBOX_MAX_ATTEMPTS],
      )

      const result: RelayOutboxResult = {
        claimed: claimed.length,
        published: 0,
        retried: 0,
        dead: swept.length,
      }

      for (const row of claimed) {
        const event = toOutboxRecord(row)
        // Defence in depth: a row that bypassed insertOutbox with
        // an otp event type is dead-lettered, never delivered.
        if (isOtpEventType(event.eventType)) {
          const { rows } = await executor.query<{ id: string }>(
            `update jobs_outbox_events
             set status = 'dead', last_error = $3
             where id = $1 and status = 'pending' and attempts = $2
             returning id`,
            [
              event.id,
              event.attempts,
              "otp event types are refused in the outbox; dead-lettered undelivered",
            ],
          )
          if (rows.length > 0) result.dead += 1
          continue
        }
        try {
          await consumer(event)
        } catch (error) {
          const message = (
            error instanceof Error ? error.message : String(error)
          ).slice(0, MAX_ERROR_CHARS)
          const exhausted = event.attempts >= OUTBOX_MAX_ATTEMPTS
          // Same backoff shape as jobs (decision 9): the relay is
          // an internal-class job, so internal bounds apply; the
          // 8-attempt dead threshold is decision 9's own number.
          // The attempts guard means a stale relay whose lease was
          // reclaimed cannot overwrite the new owner's outcome.
          const nextAttemptAt = new Date(
            at.getTime() + retryDelayMs("internal", event.attempts, random),
          )
          const { rows } = await executor.query<{ id: string }>(
            `update jobs_outbox_events
             set status = case when $4 then 'dead'::jobs_outbox_status
                               else 'pending'::jobs_outbox_status end,
                 next_attempt_at = case when $4 then next_attempt_at else $5 end,
                 last_error = $3
             where id = $1 and status = 'pending' and attempts = $2
             returning id`,
            [event.id, event.attempts, message, exhausted, nextAttemptAt],
          )
          if (rows.length > 0) {
            if (exhausted) result.dead += 1
            else result.retried += 1
          }
          continue
        }
        // Mark published only after the consumer accepted. If this
        // update is lost (crash, stale claim), the event redelivers
        // and the consumer dedupes on idempotencyKey.
        const { rows } = await executor.query<{ id: string }>(
          `update jobs_outbox_events
           set status = 'published', published_at = $3, last_error = null
           where id = $1 and status = 'pending' and attempts = $2
           returning id`,
          [event.id, event.attempts, now()],
        )
        if (rows.length > 0) result.published += 1
      }

      return result
    },
  }
}
