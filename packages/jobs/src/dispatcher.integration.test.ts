import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { Pool } from "pg"
import { runDispatcherOnce } from "./dispatcher.js"
import { createPostgresJobQueue } from "./postgres-job-queue.js"
import { createPostgresJobsPurge } from "./purge.js"
import { createJobRegistry, defineJob } from "./registry.js"

// Integration proof against real Postgres (#140 slice 11C: scheduled
// double-fire enqueues once per period through the real queue, a
// claimed job runs through the registry to succeeded, an unknown
// type dead-letters, and the retention purge deletes only rows
// strictly older than each decision-13 cutoff). Runs only when
// DATABASE_URL points at a local/CI test database; without one the
// suite skips and proves nothing, which the PR body must say plainly.
//
// No product migration ships these tables yet (erp-db re-export +
// migration land with the wiring slice), so this suite creates them
// with DDL mirroring src/drizzle/schema.ts if absent, as slices
// 11A/11B do. Keep the DDL in step with the schema.
const url = process.env.DATABASE_URL

function isSafeTestDatabase(connectionString: string): boolean {
  try {
    const parsed = new URL(connectionString)
    const local = ["localhost", "127.0.0.1", "::1", "[::1]", "postgres"].includes(
      parsed.hostname,
    )
    const named = /(^|[_-])(test|e2e|ci)($|[_-])/i.test(
      decodeURIComponent(parsed.pathname.replace(/^\//, "")),
    )
    return local && named
  } catch {
    return false
  }
}

const withDatabase = url && isSafeTestDatabase(url) ? describe : describe.skip

const DDL = `
do $$ begin
  create type jobs_job_status as enum ('pending', 'running', 'succeeded', 'dead');
exception when duplicate_object then null;
end $$;
create table if not exists jobs_jobs (
  id uuid primary key,
  type text not null,
  payload jsonb not null,
  payload_version integer not null default 1,
  status jobs_job_status not null default 'pending',
  run_at timestamptz not null default now(),
  attempts integer not null default 0,
  max_attempts integer not null default 5,
  idempotency_key text,
  lease_owner text,
  lease_expires_at timestamptz,
  fencing_token integer not null default 0,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  constraint jobs_jobs_payload_version_check check (payload_version >= 1),
  constraint jobs_jobs_attempts_check check (attempts >= 0),
  constraint jobs_jobs_max_attempts_check check (max_attempts >= 1),
  constraint jobs_jobs_fencing_token_check check (fencing_token >= 0)
);
create unique index if not exists jobs_jobs_idempotency_key_uidx
  on jobs_jobs (idempotency_key) where idempotency_key is not null;
create index if not exists jobs_jobs_pending_run_at_idx
  on jobs_jobs (status, run_at) where status = 'pending';
create index if not exists jobs_jobs_lease_expires_at_idx
  on jobs_jobs (lease_expires_at) where status = 'running';
do $$ begin
  create type jobs_outbox_status as enum ('pending', 'published', 'dead');
exception when duplicate_object then null;
end $$;
create table if not exists jobs_outbox_events (
  id uuid primary key,
  aggregate_type text not null,
  aggregate_id text not null,
  event_type text not null,
  payload jsonb not null,
  idempotency_key text not null,
  status jobs_outbox_status not null default 'pending',
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  last_error text,
  created_at timestamptz not null default now(),
  published_at timestamptz,
  constraint jobs_outbox_events_attempts_check check (attempts >= 0)
);
create unique index if not exists jobs_outbox_events_idempotency_key_uidx
  on jobs_outbox_events (idempotency_key);
create index if not exists jobs_outbox_events_unpublished_idx
  on jobs_outbox_events (published_at, next_attempt_at)
  where published_at is null;
`

withDatabase("dispatcher + purge against real Postgres", () => {
  let pool: Pool
  const NOW = new Date("2026-12-27T03:00:30Z")
  const handled: string[] = []
  const definition = defineJob({
    type: "purge.jobs",
    payloadVersion: 1,
    retryClass: "internal",
    parsePayload: (payload) => payload as { period: string },
    handler: async (payload) => {
      handled.push(payload.period)
    },
  })
  const registry = createJobRegistry([definition])
  const dispatch = () =>
    runDispatcherOnce({
      queue: createPostgresJobQueue(pool, { now: () => NOW, random: () => 1 }),
      registry,
      scheduled: [
        { definition, schedule: { kind: "daily", hourUtc: 3, minuteUtc: 0 } },
      ],
      workerId: "worker-1",
      now: NOW,
    })

  beforeAll(async () => {
    pool = new Pool({ connectionString: url, max: 10 })
    await pool.query(DDL)
  })

  afterAll(async () => {
    await pool.end()
  })

  beforeEach(async () => {
    handled.length = 0
    await pool.query("truncate table jobs_jobs, jobs_outbox_events")
  })

  it("cron double-fire enqueues and runs one scheduled job per period", async () => {
    const first = await dispatch()
    const second = await dispatch()
    expect(first.scheduledEnqueued).toBe(1)
    expect(second.scheduledEnqueued).toBe(0)
    expect(second.scheduledDuplicates).toBe(1)
    expect(handled).toEqual(["2026-12-27"])
    const { rows } = await pool.query(
      "select status, idempotency_key from jobs_jobs",
    )
    expect(rows).toHaveLength(1)
    expect(rows[0].status).toBe("succeeded")
    expect(rows[0].idempotency_key).toBe("scheduled:purge.jobs:2026-12-27")
  })

  it("unknown job type dead-letters permanently with reason", async () => {
    const queue = createPostgresJobQueue(pool, {
      now: () => NOW,
      random: () => 1,
    })
    await queue.enqueue({
      type: "no.such.type",
      payload: {},
      idempotencyKey: "unknown:1",
      retryClass: "internal",
      runAt: NOW,
    })
    const metrics = await runDispatcherOnce({
      queue,
      registry,
      workerId: "worker-1",
      now: NOW,
    })
    expect(metrics.unknownType).toBe(1)
    expect(metrics.dead).toBe(1)
    const { rows } = await pool.query(
      "select status, last_error from jobs_jobs where idempotency_key = 'unknown:1'",
    )
    expect(rows[0].status).toBe("dead")
    expect(rows[0].last_error).toContain("unknown job type")
  })

  it("purge deletes only rows strictly older than each cutoff", async () => {
    const day = 24 * 60 * 60_000
    const insertJob = (n: number, status: string, at: Date) =>
      pool.query(
        `insert into jobs_jobs
           (id, type, payload, status, completed_at, updated_at, created_at)
         values ($1, 'purge.jobs', '{}', $2, $3, $3, $3)`,
        [`01900000-0000-7000-8000-00000000000${n}`, status, at],
      )
    // Succeeded: 31d old deleted, exactly 30d kept, 1d kept.
    await insertJob(1, "succeeded", new Date(NOW.getTime() - 31 * day))
    await insertJob(2, "succeeded", new Date(NOW.getTime() - 30 * day))
    await insertJob(3, "succeeded", new Date(NOW.getTime() - 1 * day))
    // Dead: 366d old deleted, exactly 365d kept.
    await insertJob(4, "dead", new Date(NOW.getTime() - 366 * day))
    await insertJob(5, "dead", new Date(NOW.getTime() - 365 * day))
    // Pending rows are never purged, however old.
    await insertJob(6, "pending", new Date(NOW.getTime() - 400 * day))
    const insertOutbox = (n: number, status: string, at: Date) =>
      pool.query(
        `insert into jobs_outbox_events
           (id, aggregate_type, aggregate_id, event_type, payload,
            idempotency_key, status, published_at, created_at)
         values ($1, 'invoice', $2, 'invoice.issued', '{}', $3, $4, $5, $5)`,
        [
          `01900000-0000-7000-8000-00000000001${n}`,
          `inv-${n}`,
          `invoice.issued:inv-${n}`,
          status,
          at,
        ],
      )
    await insertOutbox(1, "published", new Date(NOW.getTime() - 31 * day))
    await insertOutbox(2, "published", new Date(NOW.getTime() - 30 * day))
    await insertOutbox(3, "dead", new Date(NOW.getTime() - 400 * day))

    const result = await createPostgresJobsPurge(pool).purgeOnce(NOW)
    expect(result).toEqual({
      succeededJobsDeleted: 1,
      deadJobsDeleted: 1,
      publishedOutboxDeleted: 1,
    })
    const jobs = await pool.query("select count(*)::int as n from jobs_jobs")
    const outbox = await pool.query(
      "select count(*)::int as n from jobs_outbox_events",
    )
    expect(jobs.rows[0].n).toBe(4)
    expect(outbox.rows[0].n).toBe(2)
  })
})
