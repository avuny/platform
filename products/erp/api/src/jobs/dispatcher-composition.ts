import {
  createJobRegistry,
  createPostgresJobQueue,
  runDispatcherOnce,
  type DispatcherMetrics,
  type JobRegistry,
  type OutboxRelay,
  type ScheduledJob,
  type SqlExecutor,
} from "@avuny/jobs";

/**
 * Workers composition for the jobs dispatcher (#140 slice 11C0,
 * decision 7): the transport-free core in `@avuny/jobs` is wired here
 * to the two entries the decision names — the Workers Cron Trigger
 * (`scheduled`, minute cadence, see wrangler.jsonc) and the
 * authenticated internal invoke endpoint for local/CI runs. This
 * module owns env-shaped inputs (the shared secret), the executor
 * (the same pg Pool the auth stores use) and the registry; the core
 * port stays in `packages/jobs` with no provider SDK.
 *
 * Shape follows books `apps/server` worker-wiring (assembly-order):
 * `scheduled` ignores crons it does not own (returns false so the
 * entry can chain handlers) and a failed pass throws, because the
 * ops alert path reads Workers invocation outcomes, not log lines —
 * a pass that only logged would look successful. Named divergence
 * from books: no queue consumer and no per-module cron chain yet;
 * one dispatcher owns the minute cron.
 *
 * Execution shape (11C0 spike decision, measurements in the PR):
 * batch 20 claim + sequential handlers + 60s lease + 20s heartbeat
 * run inside the cron invocation. CPU is I/O-bound (claim/complete
 * are single statements); wall is the sum of handler times, bounded
 * by the 15-minute cron wall limit, so a registered type whose
 * handlers routinely approach the 50s timeout does not belong in a
 * batch-20 sequential pass — the named alternative then is a
 * claim-one loop or a separate executor, recorded as a decision,
 * never a silent shrink of batch/lease numbers. Overlapping passes
 * (a pass outliving the minute cadence) are safe by construction:
 * SKIP LOCKED claim, fencing tokens, period-keyed scheduled
 * enqueue.
 *
 * No job logic lives in request handlers: the invoke endpoint only
 * authenticates and runs one dispatcher pass, exactly like the cron
 * entry.
 */

/** Minute cadence (decision 7); must match wrangler.jsonc verbatim. */
export const DISPATCHER_CRON = "* * * * *";
/** Decision 3 numbers, passed explicitly so the shape is visible. */
export const DISPATCHER_BATCH_SIZE = 20;
export const DISPATCHER_LEASE_SECONDS = 60;
export const DISPATCHER_HEARTBEAT_MS = 20_000;
/** Internal invoke route; intercepted by the entry, never in OpenAPI. */
export const DISPATCHER_INVOKE_PATH = "/internal/jobs/dispatch";
export const DISPATCHER_INVOKE_SECRET_HEADER = "x-dispatcher-invoke-secret";

export interface DispatcherLogger {
  info: (fields: Record<string, unknown>, message: string) => void;
  error: (fields: Record<string, unknown>, message: string) => void;
}

export interface ErpDispatcher {
  /** One dispatcher pass; the cron entry and invoke endpoint share it. */
  runOnce: (now?: Date) => Promise<DispatcherMetrics>;
  /**
   * Cron entry. Returns false for crons this dispatcher does not own
   * (books worker-wiring shape); throws on a failed pass so the
   * Workers outcome is a failure, not a silent log line.
   */
  scheduled: (controller: { cron: string }) => Promise<boolean>;
  /**
   * Authenticated internal invoke (decision 7): shared-secret header,
   * fail-closed — no secret configured means the endpoint does not
   * exist (404), a mismatched secret is 401, and the dispatcher runs
   * only after both checks pass. Never public unauthenticated.
   */
  invoke: (request: Request) => Promise<Response>;
}

export interface ErpDispatcherOptions {
  /** The composition root's pg Pool (or a transaction client in tests). */
  executor: SqlExecutor;
  /**
   * Handler registry for this product api. Empty until the first
   * real handlers land (revocation retry, purges — next slices): a
   * claimed job of an unregistered type dead-letters permanently
   * with reason (decision 6), so producers must not enqueue before
   * their handler registers here.
   */
  registry?: JobRegistry;
  scheduled?: readonly ScheduledJob[];
  /** Outbox relay; omitted until the first consumer is wired. */
  relay?: OutboxRelay;
  /** Shared secret for the invoke endpoint; unset disables it. */
  invokeSecret?: string;
  workerId?: string;
  logger?: DispatcherLogger;
  /** Injectable pass for unit tests of the transport guards. */
  runOnceOverride?: (now?: Date) => Promise<DispatcherMetrics>;
}

async function secretMatches(
  presented: string | null,
  expected: string,
): Promise<boolean> {
  if (!presented) return false;
  // Compare digests so the comparison is constant-time in the secret
  // bytes and leaks neither length nor prefix.
  const encoder = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(presented)),
    crypto.subtle.digest("SHA-256", encoder.encode(expected)),
  ]);
  const left = new Uint8Array(a);
  const right = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) {
    diff |= (left[i] as number) ^ (right[i] as number);
  }
  return diff === 0;
}

const json = (body: unknown, status: number): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

export function createErpDispatcher(
  options: ErpDispatcherOptions,
): ErpDispatcher {
  const queue = createPostgresJobQueue(options.executor);
  const registry = options.registry ?? createJobRegistry([]);
  const workerId =
    options.workerId ?? `erp-api-${crypto.randomUUID()}`;
  const logger = options.logger;

  const runOnce =
    options.runOnceOverride ??
    ((now?: Date) =>
      runDispatcherOnce({
        queue,
        registry,
        scheduled: options.scheduled,
        relay: options.relay,
        workerId,
        batchSize: DISPATCHER_BATCH_SIZE,
        leaseSeconds: DISPATCHER_LEASE_SECONDS,
        heartbeatMs: DISPATCHER_HEARTBEAT_MS,
        now,
        onMetrics: (metrics) =>
          logger?.info(
            { event: "jobs.dispatcher.pass", workerId, ...metrics },
            "jobs dispatcher pass",
          ),
        // Heartbeat failures surface, never swallow (11C0): the lease
        // may expire and the job be reclaimed mid-pass; fencing makes
        // that a duplicate run, but ops must see it. Event + job id
        // + error message only — never payload or secret.
        onHeartbeatError: (job, error) =>
          logger?.error(
            {
              event: "jobs.dispatcher.heartbeat.failed",
              workerId,
              jobId: job.id,
              jobType: job.type,
              error: error instanceof Error ? error.message : String(error),
            },
            "jobs dispatcher heartbeat failed",
          ),
      }));

  return {
    runOnce,
    async scheduled(controller) {
      if (controller.cron !== DISPATCHER_CRON) return false;
      const startedAt = Date.now();
      try {
        const metrics = await runOnce();
        logger?.info(
          {
            event: "jobs.dispatcher.scheduled.ok",
            cron: controller.cron,
            wallMs: Date.now() - startedAt,
            ...metrics,
          },
          "jobs dispatcher cron pass ok",
        );
        return true;
      } catch (error) {
        logger?.error(
          {
            event: "jobs.dispatcher.scheduled.failed",
            cron: controller.cron,
            wallMs: Date.now() - startedAt,
            error: error instanceof Error ? error.message : String(error),
          },
          "jobs dispatcher cron pass failed",
        );
        // Propagate: the Workers outcome is the alert signal (books
        // worker-wiring); the next minute's cron is the retry.
        throw error;
      }
    },
    async invoke(request) {
      // Fail closed: without a configured secret the endpoint does
      // not exist, whatever the caller presents.
      if (!options.invokeSecret) return json({ ok: false }, 404);
      if (request.method !== "POST") return json({ ok: false }, 405);
      const presented = request.headers.get(
        DISPATCHER_INVOKE_SECRET_HEADER,
      );
      if (!(await secretMatches(presented, options.invokeSecret))) {
        return json({ ok: false }, 401);
      }
      try {
        const metrics = await runOnce();
        return json({ ok: true, metrics }, 200);
      } catch (error) {
        logger?.error(
          {
            event: "jobs.dispatcher.invoke.failed",
            error: error instanceof Error ? error.message : String(error),
          },
          "jobs dispatcher invoke pass failed",
        );
        return json({ ok: false }, 500);
      }
    },
  };
}
