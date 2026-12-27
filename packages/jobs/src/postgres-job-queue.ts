import type {
  ClaimJobsInput,
  CompleteJobInput,
  EnqueueJobInput,
  EnqueueJobResult,
  FailJobInput,
  HeartbeatJobInput,
  JobQueue,
  JobRecord,
  SqlExecutor,
} from "./port.js"
import { RETRY_CLASS_POLICIES, type RetryClassPolicy } from "./retry.js"
import type { RetryClass } from "./port.js"
import { uuidv7 } from "./uuidv7.js"

/** Payload cap at enqueue (#140 decision 6): large work references row ids, never blobs. */
export const MAX_PAYLOAD_BYTES = 64 * 1024
/** `last_error` truncation, matching the attempts-history cap in decision 2. */
export const MAX_ERROR_CHARS = 4096
export const DEFAULT_BATCH_SIZE = 20
export const DEFAULT_LEASE_SECONDS = 60
/**
 * First-crash marker written to `last_error` on lease reclaim. A
 * second consecutive crash-reclaim sees the marker and dead-letters
 * the job as poison (#140 decision 4) without a schema column: a
 * normal `fail` overwrites `last_error` and clears the marker, so
 * only consecutive crashes count.
 */
export const CRASH_RECLAIM_MARKER =
  "lease expired: worker presumed crashed (1 of 2 before poison dead-letter)"
export const POISON_DEAD_LETTER_REASON =
  "poison: worker crashed twice (lease expired on consecutive attempts)"

interface JobRow {
  id: string
  type: string
  payload: unknown
  payload_version: number
  status: JobRecord["status"]
  run_at: Date | string
  attempts: number
  max_attempts: number
  idempotency_key: string | null
  lease_owner: string | null
  lease_expires_at: Date | string | null
  fencing_token: number
  last_error: string | null
  created_at: Date | string
  updated_at: Date | string
  completed_at: Date | string | null
}

const toDate = (value: Date | string): Date =>
  value instanceof Date ? value : new Date(value)
const toDateOrNull = (value: Date | string | null): Date | null =>
  value === null ? null : toDate(value)

function toJobRecord(row: JobRow): JobRecord {
  return {
    id: row.id,
    type: row.type,
    payload: row.payload,
    payloadVersion: row.payload_version,
    status: row.status,
    runAt: toDate(row.run_at),
    attempts: row.attempts,
    maxAttempts: row.max_attempts,
    idempotencyKey: row.idempotency_key,
    leaseOwner: row.lease_owner,
    leaseExpiresAt: toDateOrNull(row.lease_expires_at),
    fencingToken: row.fencing_token,
    lastError: row.last_error,
    createdAt: toDate(row.created_at),
    updatedAt: toDate(row.updated_at),
    completedAt: toDateOrNull(row.completed_at),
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

/** Retry class is mandatory with no silent default (#140 decision 4). */
function requireRetryClassPolicy(retryClass: RetryClass): RetryClassPolicy {
  const policy = RETRY_CLASS_POLICIES[retryClass]
  if (!policy) {
    throw new Error(
      `jobs: retryClass must be one of ${Object.keys(RETRY_CLASS_POLICIES).join(", ")}`,
    )
  }
  return policy
}

export interface PostgresJobQueueOptions {
  /** Injectable clock/id/random for tests; production defaults are real. */
  now?: () => Date
  newId?: () => string
  random?: () => number
}

/**
 * Postgres adapter behind the `JobQueue` port. The executor is
 * supplied by the composition root: a pool for the dispatcher, or a
 * transaction client when enqueue must commit with the business
 * write. Reads no env, holds no provider SDK.
 */
export function createPostgresJobQueue(
  executor: SqlExecutor,
  options: PostgresJobQueueOptions = {},
): JobQueue {
  const now = options.now ?? (() => new Date())
  const newId = options.newId ?? (() => uuidv7())
  const random = options.random ?? Math.random

  return {
    async enqueue(input: EnqueueJobInput): Promise<EnqueueJobResult> {
      const type = requireNonEmpty(input.type, "type")
      const idempotencyKey = requireNonEmpty(input.idempotencyKey, "idempotencyKey")
      if (input.payload === undefined) {
        throw new Error("jobs: payload must be a JSON value (use null for none)")
      }
      const payloadJson = JSON.stringify(input.payload)
      if (payloadJson === undefined) {
        throw new Error("jobs: payload must be a JSON value (use null for none)")
      }
      if (new TextEncoder().encode(payloadJson).length > MAX_PAYLOAD_BYTES) {
        throw new Error(`jobs: payload exceeds ${MAX_PAYLOAD_BYTES} bytes; reference row ids instead`)
      }
      const payloadVersion = requirePositiveInteger(input.payloadVersion ?? 1, "payloadVersion")
      const policy = requireRetryClassPolicy(input.retryClass)
      const maxAttempts = requirePositiveInteger(
        input.maxAttempts ?? policy.maxAttempts,
        "maxAttempts",
      )
      if (maxAttempts > policy.maxAttempts) {
        throw new Error(
          `jobs: maxAttempts ${maxAttempts} exceeds the ${input.retryClass} cap ${policy.maxAttempts}; overrides may only lower caps`,
        )
      }
      const at = now()
      // Claim-first idempotency (books `notification_log` shape): the
      // unique index decides, never a pre-check, so concurrent
      // duplicate enqueue creates exactly one job.
      const inserted = await executor.query<JobRow>(
        `insert into jobs_jobs
           (id, type, payload, payload_version, status, run_at, attempts,
            max_attempts, idempotency_key, fencing_token, created_at, updated_at)
         values ($1, $2, $3::jsonb, $4, 'pending', $5, 0, $6, $7, 0, $8, $8)
         on conflict (idempotency_key) where idempotency_key is not null do nothing
         returning *`,
        [newId(), type, payloadJson, payloadVersion, input.runAt ?? at, maxAttempts, idempotencyKey, at],
      )
      if (inserted.rows[0]) return { job: toJobRecord(inserted.rows[0]), created: true }
      const existing = await executor.query<JobRow>(
        `select * from jobs_jobs where idempotency_key = $1`,
        [idempotencyKey],
      )
      if (!existing.rows[0]) {
        throw new Error("jobs: enqueue conflicted but no existing job was found")
      }
      return { job: toJobRecord(existing.rows[0]), created: false }
    },

    async claim(input: ClaimJobsInput): Promise<JobRecord[]> {
      const workerId = requireNonEmpty(input.workerId, "workerId")
      const batchSize = requirePositiveInteger(input.batchSize ?? DEFAULT_BATCH_SIZE, "batchSize")
      const leaseSeconds = requirePositiveInteger(
        input.leaseSeconds ?? DEFAULT_LEASE_SECONDS,
        "leaseSeconds",
      )
      const at = input.now ?? now()
      // One statement (#140 decision 3): SKIP LOCKED means two
      // dispatchers claiming simultaneously never receive the same
      // job, and the fencing token increments on every claim so a
      // zombie worker cannot overwrite a reclaimed job's result.
      const { rows } = await executor.query<JobRow>(
        `with claimed as (
           update jobs_jobs
           set status = 'running',
               lease_owner = $1,
               lease_expires_at = $2::timestamptz + ($3 * interval '1 second'),
               fencing_token = fencing_token + 1,
               attempts = attempts + 1,
               updated_at = $2
           where id in (
             select id from jobs_jobs
             where status = 'pending' and run_at <= $2
             order by run_at, id
             limit $4
             for update skip locked
           )
           returning *
         )
         select * from claimed order by run_at, id`,
        [workerId, at, leaseSeconds, batchSize],
      )
      return rows.map(toJobRecord)
    },

    async complete(input: CompleteJobInput): Promise<JobRecord | null> {
      const at = input.now ?? now()
      const { rows } = await executor.query<JobRow>(
        `update jobs_jobs
         set status = 'succeeded', lease_owner = null, lease_expires_at = null,
             last_error = null, completed_at = $3, updated_at = $3
         where id = $1 and status = 'running' and fencing_token = $2
         returning *`,
        [input.id, input.fencingToken, at],
      )
      return rows[0] ? toJobRecord(rows[0]) : null
    },

    async fail(input: FailJobInput): Promise<JobRecord | null> {
      const at = input.now ?? now()
      const policy = requireRetryClassPolicy(input.retryClass)
      const error = input.error.slice(0, MAX_ERROR_CHARS)
      // Backoff is computed in SQL from the row's own attempts
      // (`min(2^attempts * base, cap) * jitter`, full jitter), so the
      // transition stays one fencing-guarded statement. Exhausted or
      // permanent failures dead-letter with last_error preserved;
      // dead is a status, not a table, so replay is one update.
      const { rows } = await executor.query<JobRow>(
        `update jobs_jobs
         set status = case
               when $4 or attempts >= max_attempts then 'dead'::jobs_job_status else 'pending'::jobs_job_status end,
             run_at = case
               when $4 or attempts >= max_attempts then run_at
               else $5::timestamptz
                 + (least(power(2, attempts) * $6, $7) * $8) * interval '1 millisecond'
               end,
             lease_owner = null, lease_expires_at = null, last_error = $3,
             completed_at = case
               when $4 or attempts >= max_attempts then $5 else completed_at end,
             updated_at = $5
         where id = $1 and status = 'running' and fencing_token = $2
         returning *`,
        [input.id, input.fencingToken, error, input.permanent ?? false, at, policy.baseMs, policy.capMs, random()],
      )
      return rows[0] ? toJobRecord(rows[0]) : null
    },

    async heartbeat(input: HeartbeatJobInput): Promise<boolean> {
      const at = input.now ?? now()
      const leaseSeconds = requirePositiveInteger(
        input.leaseSeconds ?? DEFAULT_LEASE_SECONDS,
        "leaseSeconds",
      )
      const { rows } = await executor.query<{ id: string }>(
        `update jobs_jobs
         set lease_expires_at = $3::timestamptz + ($4 * interval '1 second'),
             updated_at = $3
         where id = $1 and status = 'running' and fencing_token = $2
         returning id`,
        [input.id, input.fencingToken, at, leaseSeconds],
      )
      return rows.length > 0
    },

    async reclaimExpiredLeases(at: Date = now()): Promise<string[]> {
      // A job whose worker died mid-handler returns to pending with
      // the crash marker in last_error; a second consecutive crash
      // (marker still present) dead-letters as poison, and one that
      // already exhausted its attempts dead-letters instead of being
      // reclaimed in a loop (#140 decision 4).
      const { rows } = await executor.query<{ id: string }>(
        `update jobs_jobs
         set status = case
               when last_error like $2 || '%' or attempts >= max_attempts
                 then 'dead'::jobs_job_status else 'pending'::jobs_job_status end,
             lease_owner = null, lease_expires_at = null,
             last_error = case
               when last_error like $2 || '%' then $3
               when attempts >= max_attempts
                 then coalesce(last_error, 'lease expired with attempts exhausted')
               else $2 || coalesce(' (previous error: ' || last_error || ')', '') end,
             completed_at = case
               when last_error like $2 || '%' or attempts >= max_attempts
                 then $1 else completed_at end,
             updated_at = $1
         where status = 'running' and lease_expires_at <= $1
         returning id`,
        [at, CRASH_RECLAIM_MARKER, POISON_DEAD_LETTER_REASON],
      )
      return rows.map((row) => row.id)
    },
  }
}
