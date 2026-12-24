// Postgres-backed checks for CI. Deliberately independent of the application
// schema: they must pass on an empty database, before the first migration
// exists, and keep passing after migrations land.
//
// Run through `pnpm test:postgres`, which skips when DATABASE_URL is unset.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import pg from "pg";

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });

test.before(async () => {
  await client.connect();
});

test.after(async () => {
  await client.end();
});

test("the database answers, and it is a primary", async () => {
  const { rows } = await client.query(
    "select current_database() as db, current_setting('server_version') as version, pg_is_in_recovery() as standby",
  );
  assert.equal(rows.length, 1);
  assert.ok(rows[0].db, "current_database() must name a database");
  assert.match(rows[0].version, /^\d+/, "server_version must look like a Postgres version");
  assert.equal(rows[0].standby, false, "the CI database must be a primary, not a standby");
});

test("it is a real server: transactions and DDL roll back", async () => {
  await client.query("begin");
  await client.query("create table ci_probe_transaction (x int)");
  await client.query("rollback");
  const { rows } = await client.query("select to_regclass('public.ci_probe_transaction') as rel");
  assert.equal(rows[0].rel, null, "rollback must undo DDL - a stub would not");
});

test("recorded migrations are files that exist in the repo", async () => {
  const { rows: table } = await client.query(
    "select to_regclass('public.schema_migrations') as rel",
  );
  if (!table[0].rel) {
    // No migrations have ever been applied: the repo has no migrations
    // directory yet. That is a valid state for this job, not a failure.
    assert.ok(true, "no schema_migrations table: nothing recorded, nothing to check");
    return;
  }
  const { rows } = await client.query("select name from schema_migrations order by name");
  for (const row of rows) {
    assert.ok(existsSync(row.name), `recorded migration ${row.name} is not on disk`);
  }
});

test("with no migration recorded by any runner the database holds no application tables", async () => {
  // Runner-agnostic on purpose: this runner records in schema_migrations, a
  // package-provided runner (drizzle-kit, for instance) records in its own
  // journal. Whichever one applies migrations, its bookkeeping proves that the
  // tables are expected; only a database no runner has touched may be empty.
  const { rows: mine } = await client.query(
    "select to_regclass('public.schema_migrations') as rel",
  );
  const { rows: theirs } = await client.query(
    "select count(*)::int as n from information_schema.tables where table_schema = 'drizzle'",
  );
  const { rows: applied } = mine[0].rel
    ? await client.query("select count(*)::int as n from schema_migrations")
    : { rows: [{ n: 0 }] };
  if (applied[0].n > 0 || theirs[0].n > 0) {
    return; // a migration runner has been here; its tables are expected
  }
  const { rows } = await client.query(
    `select table_name from information_schema.tables
     where table_schema = 'public' and table_name <> 'schema_migrations'
     order by table_name`,
  );
  assert.deepEqual(
    rows.map((r) => r.table_name),
    [],
    "no runner has recorded a migration, so no application table may exist",
  );
});
