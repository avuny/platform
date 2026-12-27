import type { JobRecord, RetryClass } from "./port.js"

/**
 * Typed handler registry (#140 decisions 4 + 6, slice 11C).
 *
 * One registry per product api: the product registers every job type
 * it can run, with its retry class, payload version, timeout and
 * payload validation. The dispatcher dead-letters a claimed job whose
 * type or payload version is not registered here — permanently, with
 * reason, never by crashing the dispatcher loop.
 *
 * Payload validation is a plain function returning the typed payload
 * or throwing, so this universal package carries no schema-library
 * dependency; products pass their zod schema's `parse` (decision 6)
 * or an equivalent validator. A validation throw is a permanent
 * failure: retrying the same payload cannot fix it.
 */

export const DEFAULT_HANDLER_TIMEOUT_MS = 50_000
/** Decision 3: a per-type timeout override never exceeds 10 minutes. */
export const MAX_HANDLER_TIMEOUT_MS = 10 * 60_000

export interface JobDefinition<Payload = unknown> {
  type: string
  payloadVersion: number
  /** Mandatory per definition (#140 decision 4); no silent default. */
  retryClass: RetryClass
  /** May only lower the retry-class cap; enforced again at enqueue. */
  maxAttempts?: number
  /** Default 50s, never above 10 minutes (#140 decision 3). */
  timeoutMs?: number
  /** Returns the typed payload or throws; a throw dead-letters. */
  parsePayload: (payload: unknown) => Payload
  /**
   * Must be safe to run twice for the same job (at-least-once):
   * state the idempotency argument in the handler's PR body.
   */
  handler: (payload: Payload, job: JobRecord) => Promise<void>
}

/**
 * A definition with its payload type erased for storage. The
 * dispatcher only ever feeds a handler the payload its own
 * `parsePayload` returned, so erasure cannot cross payloads.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type ErasedJobDefinition = JobDefinition<any>

export interface JobRegistry {
  get(type: string): ErasedJobDefinition | undefined
  types(): string[]
}

function requireNonEmpty(value: string, field: string): string {
  const trimmed = value.trim()
  if (!trimmed) throw new Error(`job definition ${field} must not be empty`)
  return trimmed
}

/** Validates a definition at registration time, not at claim time. */
export function defineJob<Payload>(
  definition: JobDefinition<Payload>,
): JobDefinition<Payload> {
  requireNonEmpty(definition.type, "type")
  if (!Number.isInteger(definition.payloadVersion) || definition.payloadVersion < 1) {
    throw new Error(`job ${definition.type}: payloadVersion must be a positive integer`)
  }
  const timeoutMs = definition.timeoutMs ?? DEFAULT_HANDLER_TIMEOUT_MS
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0 || timeoutMs > MAX_HANDLER_TIMEOUT_MS) {
    throw new Error(
      `job ${definition.type}: timeoutMs must be within 1..${MAX_HANDLER_TIMEOUT_MS} (decision 3)`,
    )
  }
  if (
    definition.maxAttempts !== undefined &&
    (!Number.isInteger(definition.maxAttempts) || definition.maxAttempts < 1)
  ) {
    throw new Error(`job ${definition.type}: maxAttempts must be a positive integer`)
  }
  return definition
}

export function createJobRegistry(
  definitions: readonly ErasedJobDefinition[],
): JobRegistry {
  const byType = new Map<string, ErasedJobDefinition>()
  for (const definition of definitions) {
    defineJob(definition)
    if (byType.has(definition.type)) {
      throw new Error(`duplicate job type registered: ${definition.type}`)
    }
    byType.set(definition.type, definition)
  }
  return {
    get: (type) => byType.get(type),
    types: () => [...byType.keys()],
  }
}
