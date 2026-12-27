import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { Pool } from "pg"
import { createPostgresJobQueue } from "./postgres-job-queue.js"

// Integration proof against real Postgres (#140 slice 11A acceptance:
// idempotent enqueue, SKIP LOCKED claim, fencing rejection and
// retry-class bounds on real Postgres). Runs only when DATABASE_URL
// points at a local/CI database; the CI Postgres workflow migrates
// the real schema, then runs this package's tests. Without a
// database the suite skips, the way the auth race suite does, so a
// checkout with no Postgres stays green — and proves nothing, which
// the PR body must say plainly.
//
// Slice 1 ships the schema in @avuny/jobs/drizzle but no product
// migration yet (erp-db re-export + migration number land with the
// wiring slice), so this suite creates `jobs_jobs` with DDL mirroring
// src/drizzle/schema.ts if absent. Keep the two in step; when the
// migration lands, this DDL block goes away and the migrated table
// is used as-is.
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
`

withDatabase("postgres job queue against real Postgres", () => {
  let pool: Pool
  const T0 = new Date("2026-12-27T00:00:00Z")
  const queue = () =>
    createPostgresJobQueue(pool, { now: () => T0, random: () => 1 })

  beforeAll(async () => {
    // A Pool, not a single Client: concurrent claims/enqueues need
    // separate connections or the race never happens (auth race
    // suite, run 51761457203).
    pool = new Pool({ connectionString: url, max: 10 })
    await pool.query(DDL)
  })

  afterAll(async () => {
    await pool.end()
  })

  beforeEach(async () => {
    await pool.query("truncate table jobs_jobs")
  })

  it("concurrent duplicate enqueue creates exactly one job", async () => {
    const q = queue()
    const results = await Promise.all(
      Array.from({ length: 8 }, () =>
        q.enqueue({ retryClass: "internal", type: "purge.tombstones", payload: {}, idempotencyKey: "purge:tombstones:2026-12-27" }),
      ),
    )
    expect(results.filter((r) => r.created)).toHaveLength(1)
    expect(new Set(results.map((r) => r.job.id)).size).toBe(1)
    const { rows } = await pool.query("select count(*)::int as n from jobs_jobs")
    expect(rows[0].n).toBe(1)
  })

  it("two dispatchers claiming simultaneously never receive the same job", async () => {
    const q = queue()
    for (let i = 0; i < 10; i++) {
      await q.enqueue({ retryClass: "internal", type: "sweep", payload: { i }, idempotencyKey: `sweep:${i}` })
    }
    const [a, b] = await Promise.all([
      q.claim({ workerId: "worker-a", batchSize: 10, now: T0 }),
      q.claim({ workerId: "worker-b", batchSize: 10, now: T0 }),
    ])
    const ids = [...a, ...b].map((job) => job.id)
    expect(ids).toHaveLength(10)
    expect(new Set(ids).size).toBe(10)
    expect([...a, ...b].every((job) => job.status === "running" && job.attempts === 1)).toBe(true)
  })

  it("claims due jobs in run_at order and leaves future jobs pending", async () => {
    const q = queue()
    await q.enqueue({ retryClass: "internal", type: "sweep", payload: {}, idempotencyKey: "late", runAt: new Date(T0.getTime() - 1_000) })
    await q.enqueue({ retryClass: "internal", type: "sweep", payload: {}, idempotencyKey: "early", runAt: new Date(T0.getTime() - 5_000) })
    await q.enqueue({ retryClass: "internal", type: "sweep", payload: {}, idempotencyKey: "future", runAt: new Date(T0.getTime() + 60_000) })
    const claimed = await q.claim({ workerId: "worker-a", now: T0 })
    expect(claimed.map((job) => job.idempotencyKey)).toEqual(["early", "late"])
  })

  it("expired lease is reclaimed and zombie completion is rejected by fencing", async () => {
    const q = queue()
    await q.enqueue({ retryClass: "internal", type: "revoke", payload: {}, idempotencyKey: "revoke:1" })
    const [first] = await q.claim({ workerId: "worker-a", leaseSeconds: 60, now: T0 })
    const afterLease = new Date(T0.getTime() + 61_000)
    expect(await q.reclaimExpiredLeases(afterLease)).toEqual([first.id])
    const [second] = await q.claim({ workerId: "worker-b", now: afterLease })
    expect(second.fencingToken).toBe(first.fencingToken + 1)
    expect(second.attempts).toBe(2)
    // The zombie worker wakes up and tries to complete: rejected.
    expect(
      await q.complete({ id: first.id, fencingToken: first.fencingToken, now: afterLease }),
    ).toBeNull()
    const done = await q.complete({
      id: second.id,
      fencingToken: second.fencingToken,
      now: afterLease,
    })
    expect(done?.status).toBe("succeeded")
    expect(done?.completedAt).toEqual(afterLease)
  })

  it("fail retries inside the class backoff bound, then dead-letters exhausted", async () => {
    const q = queue()
    await q.enqueue({ retryClass: "transient-external", type: "dunning", payload: {}, idempotencyKey: "dunning:1", maxAttempts: 2 })
    const [first] = await q.claim({ workerId: "worker-a", now: T0 })
    const retried = await q.fail({
      id: first.id,
      fencingToken: first.fencingToken,
      error: "provider 503",
      retryClass: "transient-external",
      now: T0,
    })
    // attempts=1, jitter pinned to 1: min(2^1 * 5s, 15m) = 10s.
    expect(retried?.status).toBe("pending")
    expect(retried?.runAt).toEqual(new Date(T0.getTime() + 10_000))
    expect(retried?.lastError).toBe("provider 503")
    expect(retried?.leaseOwner).toBeNull()

    const [second] = await q.claim({
      workerId: "worker-a",
      now: new Date(T0.getTime() + 10_000),
    })
    const dead = await q.fail({
      id: second.id,
      fencingToken: second.fencingToken,
      error: "provider 503 again",
      retryClass: "transient-external",
      now: new Date(T0.getTime() + 10_000),
    })
    expect(dead?.status).toBe("dead")
    expect(dead?.attempts).toBe(2)
    expect(dead?.lastError).toBe("provider 503 again")
  })

  it("permanent failure dead-letters on first attempt", async () => {
    const q = queue()
    await q.enqueue({ retryClass: "internal", type: "webhook.process", payload: {}, idempotencyKey: "webhook:1" })
    const [job] = await q.claim({ workerId: "worker-a", now: T0 })
    const dead = await q.fail({
      id: job.id,
      fencingToken: job.fencingToken,
      error: "unknown payload version",
      retryClass: "internal",
      permanent: true,
      now: T0,
    })
    expect(dead?.status).toBe("dead")
    expect(dead?.attempts).toBe(1)
  })

  it("heartbeat extends the lease only for the fencing-token owner", async () => {
    const q = queue()
    await q.enqueue({ retryClass: "internal", type: "sweep", payload: {}, idempotencyKey: "sweep:hb" })
    const [job] = await q.claim({ workerId: "worker-a", leaseSeconds: 60, now: T0 })
    const at = new Date(T0.getTime() + 20_000)
    expect(await q.heartbeat({ id: job.id, fencingToken: job.fencingToken, now: at })).toBe(true)
    expect(await q.heartbeat({ id: job.id, fencingToken: job.fencingToken + 9, now: at })).toBe(false)
    const { rows } = await pool.query(
      "select lease_expires_at from jobs_jobs where id = $1",
      [job.id],
    )
    expect(rows[0].lease_expires_at).toEqual(new Date(at.getTime() + 60_000))
  })

  it("second consecutive crash-reclaim dead-letters as poison at default maxAttempts", async () => {
    const q = queue()
    // No maxAttempts override: internal cap 5, so exhaustion cannot
    // explain the dead-letter — only the poison rule can.
    const { job } = await q.enqueue({
      retryClass: "internal",
      type: "sweep",
      payload: {},
      idempotencyKey: "sweep:poison-twice",
    })
    expect(job.maxAttempts).toBe(5)
    const [first] = await q.claim({ workerId: "worker-a", leaseSeconds: 60, now: T0 })
    const afterFirstLease = new Date(T0.getTime() + 61_000)
    expect(await q.reclaimExpiredLeases(afterFirstLease)).toEqual([first.id])
    let rows = (await pool.query("select status, last_error from jobs_jobs where id = $1", [job.id])).rows
    expect(rows[0].status).toBe("pending")
    expect(rows[0].last_error).toContain("worker presumed crashed (1 of 2")
    const [second] = await q.claim({ workerId: "worker-b", leaseSeconds: 60, now: afterFirstLease })
    expect(second.attempts).toBe(2)
    expect(
      await q.reclaimExpiredLeases(new Date(afterFirstLease.getTime() + 61_000)),
    ).toEqual([second.id])
    rows = (await pool.query("select status, last_error, attempts from jobs_jobs where id = $1", [job.id])).rows
    expect(rows[0].status).toBe("dead")
    expect(rows[0].attempts).toBe(2)
    expect(rows[0].last_error).toContain("poison")
  })

  it("reclaim dead-letters a job that exhausted attempts instead of looping", async () => {
    const q = queue()
    await q.enqueue({ retryClass: "internal", type: "sweep", payload: {}, idempotencyKey: "sweep:poison", maxAttempts: 1 })
    const [job] = await q.claim({ workerId: "worker-a", leaseSeconds: 60, now: T0 })
    expect(await q.reclaimExpiredLeases(new Date(T0.getTime() + 61_000))).toEqual([job.id])
    const { rows } = await pool.query("select status, last_error from jobs_jobs where id = $1", [job.id])
    expect(rows[0].status).toBe("dead")
    expect(rows[0].last_error).toContain("lease expired")
  })
})
