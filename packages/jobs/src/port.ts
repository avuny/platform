/**
 * Job queue port (#140 slice 1, design decisions 1-5).
 *
 * Postgres is the queue: no Redis, no external broker, no Cloudflare
 * Queues in v1. The port exists so swapping the transport later does
 * not change handler code. Delivery is at-least-once: every enqueue
 * carries an idempotency key derived from the business fact, and
 * every handler must be safe to run twice.
 *
 * Books characterisation (#140 prep, 8074167877): books has no
 * generic jobs package. The shapes taken from books are claim-first
 * idempotency keys (`notification_log`) and the `FOR UPDATE SKIP
 * LOCKED` row claim with a lease (data-exchange). Lease reclaim,
 * fencing tokens and retry classes are new surface with no books
 * precedent, justified in #140 by the homeless retry columns already
 * in landed schema (`provider_revocations` attempts/next_attempt_at).
 */

export type JobStatus = "pending" | "running" | "succeeded" | "dead"

/**
 * Mandatory per job definition (#140 decision 4), with no silent
 * default: the caller declares it at enqueue (which fixes the
 * max-attempts cap) and again at fail time (which fixes the backoff
 * policy) in slice 1; the typed handler registry (later slice) will
 * own the declaration per type and supply both.
 */
export type RetryClass = "transient-external" | "billing-reconciliation" | "internal"

export interface JobRecord {
  id: string
  type: string
  payload: unknown
  payloadVersion: number
  status: JobStatus
  runAt: Date
  attempts: number
  maxAttempts: number
  idempotencyKey: string | null
  leaseOwner: string | null
  leaseExpiresAt: Date | null
  fencingToken: number
  lastError: string | null
  createdAt: Date
  updatedAt: Date
  completedAt: Date | null
}

export interface EnqueueJobInput {
  type: string
  /** JSON payload, max 64 KB enforced at enqueue. Reference row ids, never blobs, never OTP codes or secrets. */
  payload: unknown
  payloadVersion?: number
  /**
   * Derived from the business fact (e.g. `revoke:<id>`,
   * `purge:tombstones:<date>`). Duplicate enqueue is a no-op
   * returning the existing job.
   */
  idempotencyKey: string
  /** Mandatory (#140 decision 4): fixes the max-attempts cap for this job. */
  retryClass: RetryClass
  /**
   * Defaults to the retry-class cap (transient-external 5,
   * billing-reconciliation 8, internal 5). An override may only
   * lower the cap; raising it needs a recorded decision, so enqueue
   * refuses a value above the class cap.
   */
  maxAttempts?: number
  runAt?: Date
}

export interface EnqueueJobResult {
  job: JobRecord
  /** False when the idempotency key already existed and the existing job was returned. */
  created: boolean
}

export interface ClaimJobsInput {
  workerId: string
  /** Default 20 (#140 decision 3). */
  batchSize?: number
  /** Default 60 seconds (#140 decision 3). */
  leaseSeconds?: number
  now?: Date
}

export interface CompleteJobInput {
  id: string
  /** Must match the token issued at claim; a zombie worker whose lease expired is rejected. */
  fencingToken: number
  now?: Date
}

export interface FailJobInput {
  id: string
  fencingToken: number
  error: string
  /** Mandatory (#140 decision 4): the job definition's class, no default. */
  retryClass: RetryClass
  /**
   * Permanent failures never retry in any class (validation errors,
   * unknown type/payload version, permanent provider 4xx except
   * 408/429): straight to `dead` on first attempt.
   */
  permanent?: boolean
  now?: Date
}

export interface HeartbeatJobInput {
  id: string
  fencingToken: number
  /** Default 60 seconds; heartbeat every 20s for long handlers. */
  leaseSeconds?: number
  now?: Date
}

export interface JobQueue {
  enqueue(input: EnqueueJobInput): Promise<EnqueueJobResult>
  /**
   * Claims due pending jobs in `run_at, id` order. Two dispatchers
   * claiming simultaneously never receive the same job. Expired
   * leases are returned to pending by `reclaimExpiredLeases`, which
   * the dispatcher runs before claiming (#140 decision 7).
   */
  claim(input: ClaimJobsInput): Promise<JobRecord[]>
  /** Returns the completed job, or null when the fencing token no longer owns it. */
  complete(input: CompleteJobInput): Promise<JobRecord | null>
  /**
   * Retries with backoff + full jitter per retry class, or
   * dead-letters when permanent or attempts are exhausted. Returns
   * the updated job, or null when the fencing token is stale.
   */
  fail(input: FailJobInput): Promise<JobRecord | null>
  /** Extends the lease; false when the fencing token is stale. */
  heartbeat(input: HeartbeatJobInput): Promise<boolean>
  /**
   * Returns expired-lease running jobs to pending. A job whose
   * worker crashes on two consecutive attempts is dead-lettered
   * with reason `poison` (#140 decision 4), and one that exhausted
   * its attempts dead-letters instead of being reclaimed in a loop.
   * Returns the reclaimed job ids.
   */
  reclaimExpiredLeases(now?: Date): Promise<string[]>
}

/**
 * Minimal SQL executor the Postgres adapter needs. A `pg` Pool, a
 * pooled Client, or a transaction client all satisfy it; passing a
 * transaction client makes enqueue commit with the business write.
 */
export interface SqlExecutor {
  query<Row>(text: string, params?: readonly unknown[]): Promise<{ rows: Row[] }>
}
