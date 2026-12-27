import type { RetryClass } from "./port.js"

/**
 * Retry classes (#140 decision 4, exact defaults). Per-type overrides
 * may only lower caps; raising a cap needs a recorded decision.
 */
export interface RetryClassPolicy {
  maxAttempts: number
  /** Backoff is `min(2^attempts * baseMs, capMs)` with full jitter. */
  baseMs: number
  capMs: number
}

export const RETRY_CLASS_POLICIES: Record<RetryClass, RetryClassPolicy> = {
  "transient-external": { maxAttempts: 5, baseMs: 5_000, capMs: 15 * 60_000 },
  "billing-reconciliation": { maxAttempts: 8, baseMs: 5_000, capMs: 60 * 60_000 },
  internal: { maxAttempts: 5, baseMs: 30_000, capMs: 30 * 60_000 },
}

export const DEFAULT_RETRY_CLASS: RetryClass = "transient-external"

/** Upper bound of the retry delay for a job that has made `attempts` attempts. */
export function retryDelayBoundMs(retryClass: RetryClass, attempts: number): number {
  const policy = RETRY_CLASS_POLICIES[retryClass]
  return Math.min(2 ** attempts * policy.baseMs, policy.capMs)
}

/**
 * Full-jitter retry delay in `[0, bound]`. `random` is injectable so
 * tests can pin the bounds; production uses `Math.random`.
 */
export function retryDelayMs(
  retryClass: RetryClass,
  attempts: number,
  random: () => number = Math.random,
): number {
  return Math.floor(random() * retryDelayBoundMs(retryClass, attempts))
}
