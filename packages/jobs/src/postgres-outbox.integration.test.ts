import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { Pool } from "pg"
import type { OutboxEventRecord } from "./port.js"
import {
  createPostgresOutboxRelay,
  insertOutbox,
  OUTBOX_CRASH_EXHAUSTION_REASON,
  OUTBOX_MAX_ATTEMPTS,
} from "./postgres-outbox.js"

// Integration proof against real Postgres (#140 slice 11B
// acceptance: rollback leaves no event and no delivery, relay
// crash after delivery redelivers, consumer effect exactly once,
// OTP event type refused). Runs only when DATABASE_URL points at a
// local/CI database; the CI Postgres workflow runs this package's
// tests. Without a database the suite skips, the way the slice-1
// queue suite does, so a checkout with no Postgres stays green —
// and proves nothing, which the PR body must say plainly.
//
// No product migration ships the table yet (erp-db re-export +
// migration land with the wiring slice, as in slice 1), so this
// suite creates `jobs_outbox_events` with DDL mirroring
// src/drizzle/schema.ts if absent, plus a fixture aggregate table
// and a consumer-effects table. Keep the DDL in step with the
// schema; when the migration lands, this block goes away.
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
create table if not exists outbox_fixture_aggregates (
  id text primary key
);
create table if not exists outbox_fixture_effects (
  idempotency_key text primary key
);
`

withDatabase("postgres outbox against real Postgres", () => {
  let pool: Pool
  const T0 = new Date("2026-12-27T00:00:00Z")
  const event = (n: number) => ({
    aggregateType: "invoice",
    aggregateId: `inv-${n}`,
    eventType: "invoice.issued",
    payload: { invoiceId: `inv-${n}` },
    idempotencyKey: `invoice.issued:inv-${n}`,
  })
  const relay = (
    consumer: (e: OutboxEventRecord) => Promise<void>,
    executor: Pool = pool,
  ) => createPostgresOutboxRelay(executor, consumer, { now: () => T0, random: () => 1 })

  beforeAll(async () => {
    // A Pool, not a single Client: concurrent relays/inserts need
    // separate connections or the race never happens.
    pool = new Pool({ connectionString: url, max: 10 })
    await pool.query(DDL)
  })

  afterAll(async () => {
    await pool.end()
  })

  beforeEach(async () => {
    await pool.query(
      "truncate table jobs_outbox_events, outbox_fixture_aggregates, outbox_fixture_effects",
    )
  })

  it("business rollback leaves no event and no delivery; commit leaves both", async () => {
    const client = await pool.connect()
    try {
      await client.query("begin")
      await client.query("insert into outbox_fixture_aggregates (id) values ('inv-1')")
      await insertOutbox(client, event(1), { now: () => T0 })
      await client.query("rollback")

      let rows = (await pool.query("select count(*)::int as n from jobs_outbox_events")).rows
      expect(rows[0].n).toBe(0)
      rows = (await pool.query("select count(*)::int as n from outbox_fixture_aggregates")).rows
      expect(rows[0].n).toBe(0)
      let delivered = 0
      const empty = await relay(async () => {
        delivered += 1
      }).relayOnce({ now: T0 })
      expect(empty).toEqual({ claimed: 0, published: 0, retried: 0, dead: 0 })
      expect(delivered).toBe(0)

      await client.query("begin")
      await client.query("insert into outbox_fixture_aggregates (id) values ('inv-1')")
      const inserted = await insertOutbox(client, event(1), { now: () => T0 })
      expect(inserted.created).toBe(true)
      await client.query("commit")
    } finally {
      client.release()
    }
    const rows = (await pool.query("select status, published_at from jobs_outbox_events")).rows
    expect(rows).toHaveLength(1)
    expect(rows[0].status).toBe("pending")
    expect(rows[0].published_at).toBeNull()
  })

  it("concurrent duplicate insert creates exactly one event", async () => {
    const results = await Promise.all(
      Array.from({ length: 8 }, () => insertOutbox(pool, event(1), { now: () => T0 })),
    )
    expect(results.filter((r) => r.created)).toHaveLength(1)
    expect(new Set(results.map((r) => r.event.id)).size).toBe(1)
    const { rows } = await pool.query("select count(*)::int as n from jobs_outbox_events")
    expect(rows[0].n).toBe(1)
  })

  it("marks published only after the consumer accepts", async () => {
    await insertOutbox(pool, event(1), { now: () => T0 })
    const result = await relay(async (e) => {
      const { rows } = await pool.query(
        "select status, published_at from jobs_outbox_events where id = $1",
        [e.id],
      )
      expect(rows[0].status).toBe("pending")
      expect(rows[0].published_at).toBeNull()
    }).relayOnce({ now: T0 })
    expect(result).toEqual({ claimed: 1, published: 1, retried: 0, dead: 0 })
    const { rows } = await pool.query("select status, published_at, attempts from jobs_outbox_events")
    expect(rows[0].status).toBe("published")
    expect(rows[0].published_at).toEqual(T0)
    expect(rows[0].attempts).toBe(1)
  })

  it("two relays claiming simultaneously never deliver the same event", async () => {
    for (let i = 0; i < 10; i++) {
      await insertOutbox(pool, event(i), { now: () => T0 })
    }
    const delivered: string[] = []
    const consumer = async (e: OutboxEventRecord) => {
      await new Promise((resolve) => setTimeout(resolve, 20))
      delivered.push(e.idempotencyKey)
    }
    const [a, b] = await Promise.all([
      relay(consumer).relayOnce({ batchSize: 10, now: T0 }),
      relay(consumer).relayOnce({ batchSize: 10, now: T0 }),
    ])
    expect(a.published + b.published).toBe(10)
    expect(delivered).toHaveLength(10)
    expect(new Set(delivered).size).toBe(10)
  })

  it("relay crash after delivery redelivers; consumer dedupe makes effect exactly once", async () => {
    await insertOutbox(pool, event(1), { now: () => T0 })
    // Consumer effect deduplicates on idempotency_key, per contract.
    const consumer = async (e: OutboxEventRecord) => {
      await pool.query(
        "insert into outbox_fixture_effects (idempotency_key) values ($1) on conflict do nothing",
        [e.idempotencyKey],
      )
    }
    // Crash between delivery and mark-published: the mark update is lost.
    const crashingExecutor = {
      async query(text: string, params?: readonly unknown[]) {
        if (text.includes("status = 'published'")) {
          throw new Error("relay crashed before mark-published")
        }
        return pool.query(text, params as unknown[])
      },
    }
    await expect(
      createPostgresOutboxRelay(crashingExecutor, consumer, {
        now: () => T0,
        random: () => 1,
      }).relayOnce({ now: T0 }),
    ).rejects.toThrow(/crashed/)
    let rows = (await pool.query("select status, published_at, attempts from jobs_outbox_events")).rows
    expect(rows[0].status).toBe("pending")
    expect(rows[0].published_at).toBeNull()
    expect(rows[0].attempts).toBe(1)

    // After the claim lease passes, the event redelivers.
    const afterLease = new Date(T0.getTime() + 61_000)
    const result = await relay(consumer).relayOnce({ now: afterLease })
    expect(result).toEqual({ claimed: 1, published: 1, retried: 0, dead: 0 })
    rows = (await pool.query("select count(*)::int as n from outbox_fixture_effects")).rows
    expect(rows[0].n).toBe(1)
    rows = (await pool.query("select status, attempts from jobs_outbox_events")).rows
    expect(rows[0].status).toBe("published")
    expect(rows[0].attempts).toBe(2)
  })

  it("consumer failure increments attempts and backs off before retry", async () => {
    await insertOutbox(pool, event(1), { now: () => T0 })
    const failing = relay(async () => {
      throw new Error("provider 503")
    })
    const result = await failing.relayOnce({ now: T0 })
    expect(result).toEqual({ claimed: 1, published: 0, retried: 1, dead: 0 })
    const { rows } = await pool.query(
      "select status, attempts, next_attempt_at, last_error, published_at from jobs_outbox_events",
    )
    expect(rows[0].status).toBe("pending")
    expect(rows[0].attempts).toBe(1)
    // Internal-class bound at attempts=1, jitter pinned to 1: 60s.
    expect(rows[0].next_attempt_at).toEqual(new Date(T0.getTime() + 60_000))
    expect(rows[0].last_error).toBe("provider 503")
    expect(rows[0].published_at).toBeNull()
    // Not yet due: a relay inside the backoff window claims nothing.
    const early = await failing.relayOnce({ now: new Date(T0.getTime() + 30_000) })
    expect(early.claimed).toBe(0)
  })

  it("dead-letters after 8 failed attempts and never claims it again", async () => {
    await insertOutbox(pool, event(1), { now: () => T0 })
    const failing = relay(async () => {
      throw new Error("still down")
    })
    let at = T0
    for (let attempt = 1; attempt <= 8; attempt++) {
      const result = await failing.relayOnce({ now: at })
      expect(result.claimed).toBe(1)
      expect(result.dead).toBe(attempt === 8 ? 1 : 0)
      at = new Date(at.getTime() + 2 * 60 * 60_000)
    }
    const { rows } = await pool.query(
      "select status, attempts, last_error, published_at from jobs_outbox_events",
    )
    expect(rows[0].status).toBe("dead")
    expect(rows[0].attempts).toBe(8)
    expect(rows[0].last_error).toBe("still down")
    expect(rows[0].published_at).toBeNull()
    const after = await failing.relayOnce({ now: at })
    expect(after.claimed).toBe(0)
  })

  it("sweeps a due attempts=8 pending row to dead; consumer never called", async () => {
    // Seeded as the crash/hang path leaves it: 8 claims, no
    // recorded outcome, lease expired. A second row at the cap
    // whose lease has not expired must stay pending.
    await pool.query(
      `insert into jobs_outbox_events
         (id, aggregate_type, aggregate_id, event_type, payload, idempotency_key,
          status, attempts, next_attempt_at, created_at)
       values (gen_random_uuid(), 'invoice', 'inv-1', 'invoice.issued', '{}'::jsonb,
               'invoice.issued:inv-1', 'pending', $2, $1, $1),
              (gen_random_uuid(), 'invoice', 'inv-2', 'invoice.issued', '{}'::jsonb,
               'invoice.issued:inv-2', 'pending', $2, $1 + interval '60 seconds', $1)`,
      [T0, OUTBOX_MAX_ATTEMPTS],
    )
    let delivered = 0
    const result = await relay(async () => {
      delivered += 1
    }).relayOnce({ now: T0 })
    expect(result).toEqual({ claimed: 0, published: 0, retried: 0, dead: 1 })
    expect(delivered).toBe(0)
    const { rows } = await pool.query(
      "select aggregate_id, status, attempts, last_error from jobs_outbox_events order by aggregate_id",
    )
    expect(rows[0].status).toBe("dead")
    expect(rows[0].attempts).toBe(OUTBOX_MAX_ATTEMPTS)
    expect(rows[0].last_error).toBe(OUTBOX_CRASH_EXHAUSTION_REASON)
    expect(rows[1].status).toBe("pending")
    expect(rows[1].attempts).toBe(OUTBOX_MAX_ATTEMPTS)
  })

  it("crash-looping consumer is invoked exactly 8 times, then dead-letters", async () => {
    await insertOutbox(pool, event(1), { now: () => T0 })
    let invocations = 0
    const consumer = async () => {
      invocations += 1
    }
    // Every attempt crashes after delivery, before the outcome is
    // recorded: the mark-published update is lost each time.
    const crashingExecutor = {
      async query(text: string, params?: readonly unknown[]) {
        if (text.includes("status = 'published'")) {
          throw new Error("relay crashed before mark-published")
        }
        return pool.query(text, params as unknown[])
      },
    }
    const crashing = createPostgresOutboxRelay(crashingExecutor, consumer, {
      now: () => T0,
      random: () => 1,
    })
    let at = T0
    for (let attempt = 1; attempt <= OUTBOX_MAX_ATTEMPTS; attempt++) {
      await expect(crashing.relayOnce({ now: at })).rejects.toThrow(/crashed/)
      expect(invocations).toBe(attempt)
      at = new Date(at.getTime() + 61_000)
    }
    let rows = (await pool.query("select status, attempts from jobs_outbox_events")).rows
    expect(rows[0].status).toBe("pending")
    expect(rows[0].attempts).toBe(OUTBOX_MAX_ATTEMPTS)

    // Lease expired after the 8th crash: the next relay sweeps it
    // to dead instead of invoking the consumer a 9th time.
    const result = await relay(consumer).relayOnce({ now: at })
    expect(result).toEqual({ claimed: 0, published: 0, retried: 0, dead: 1 })
    expect(invocations).toBe(OUTBOX_MAX_ATTEMPTS)
    rows = (await pool.query("select status, attempts, last_error from jobs_outbox_events")).rows
    expect(rows[0].status).toBe("dead")
    expect(rows[0].attempts).toBe(OUTBOX_MAX_ATTEMPTS)
    expect(rows[0].last_error).toBe(OUTBOX_CRASH_EXHAUSTION_REASON)
  })

  it("otp event type is refused at insert and dead-lettered undelivered if bypassed", async () => {
    await expect(
      insertOutbox(pool, { ...event(1), eventType: "auth.otp.sent" }, { now: () => T0 }),
    ).rejects.toThrow(/otp/)
    let rows = (await pool.query("select count(*)::int as n from jobs_outbox_events")).rows
    expect(rows[0].n).toBe(0)

    await pool.query(
      `insert into jobs_outbox_events
         (id, aggregate_type, aggregate_id, event_type, payload, idempotency_key,
          status, attempts, next_attempt_at, created_at)
       values (gen_random_uuid(), 'identity', 'id-1', 'auth.otp.sent', '{}'::jsonb,
               'auth.otp.sent:id-1', 'pending', 0, $1, $1)`,
      [T0],
    )
    let delivered = 0
    const result = await relay(async () => {
      delivered += 1
    }).relayOnce({ now: T0 })
    expect(result).toEqual({ claimed: 1, published: 0, retried: 0, dead: 1 })
    expect(delivered).toBe(0)
    rows = (await pool.query("select status, last_error from jobs_outbox_events")).rows
    expect(rows[0].status).toBe("dead")
    expect(rows[0].last_error).toContain("otp")
  })
})
