#!/usr/bin/env node
// Applies the repo's SQL migrations to the database named by DATABASE_URL,
// in filename order, once each.
//
// Deliberately schema-agnostic: it knows nothing about the application, so it
// is correct before the first migration exists (it then prints that there is
// nothing to apply and exits 0) and keeps being correct when a real migration
// lands. It never creates a migrations directory and never invents a file.
//
// What it is not: a replacement for the owning package's migration tooling. If
// the package that owns the schema ships its own runner (drizzle-kit migrate or
// similar), that runner replaces this step in `.github/workflows/ci.yml`; until
// then this keeps CI honest about the database.
//
// It lives in tests/postgres only because that is where the Postgres driver is
// installed for CI; when the package that owns the schema ships its own runner,
// the `db:migrate:ci` script in the root package.json points at that runner and
// this file goes away.
//
// Env:
//   DATABASE_URL     the database to migrate (required once there is anything
//                    to apply; a no-op run needs no database at all)
//   MIGRATIONS_DIRS  ':'-separated directories to read, overriding the default
//   MIGRATIONS_DIR   single-directory shorthand
//
// Each file runs inside its own transaction together with the row that records
// it, so a failed migration leaves neither half behind. Files must not contain
// their own BEGIN/COMMIT.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

// Where the first real migration is expected to land (drizzle-kit's default
// output directory for the package that owns the schema).
const DEFAULT_DIRS = ["products/erp/packages/db/drizzle"];

const dirs = (process.env.MIGRATIONS_DIRS ?? process.env.MIGRATIONS_DIR ?? DEFAULT_DIRS.join(":"))
  .split(":")
  .map((d) => d.trim().replace(/\/+$/, ""))
  .filter(Boolean);

const files = [];
for (const dir of dirs) {
  if (!existsSync(dir) || !statSync(dir).isDirectory()) {
    console.log(`migrations: no directory at ${dir}`);
    continue;
  }
  const sql = readdirSync(dir).filter((name) => name.endsWith(".sql")).sort();
  if (sql.length === 0) console.log(`migrations: no .sql files in ${dir}`);
  for (const name of sql) files.push({ key: `${dir}/${name}`, path: join(dir, name) });
}

function summary(applied, already, found) {
  console.log(`migrations: applied ${applied} migration(s), ${already} already applied, ${found} found`);
}

if (files.length === 0) {
  console.log("migrations: nothing to apply");
  summary(0, 0, 0);
  process.exit(0);
}

const url = process.env.DATABASE_URL;
if (!url) {
  console.error(`migrations: ${files.length} file(s) to apply but DATABASE_URL is not set`);
  process.exit(1);
}

const { default: pg } = await import("pg");
const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  await client.query(`
    create table if not exists schema_migrations (
      name text primary key,
      applied_at timestamptz not null default now()
    )
  `);
  const { rows } = await client.query("select name from schema_migrations");
  const applied = new Set(rows.map((r) => r.name));
  let count = 0;
  for (const file of files) {
    if (applied.has(file.key)) {
      console.log(`migrations: skip ${file.key} (already applied)`);
      continue;
    }
    const sql = readFileSync(file.path, "utf8");
    await client.query("begin");
    try {
      await client.query(sql);
      await client.query("insert into schema_migrations (name) values ($1)", [file.key]);
      await client.query("commit");
    } catch (err) {
      await client.query("rollback");
      throw new Error(`migrations: ${file.key} failed: ${err.message}`, { cause: err });
    }
    console.log(`migrations: apply ${file.key}`);
    count += 1;
  }
  summary(count, applied.size, files.length);
} finally {
  await client.end();
}
