#!/usr/bin/env node
// Runs the Postgres-backed test project (tests/postgres) when DATABASE_URL is
// set, and skips cleanly with exit 0 when it is not - so a checkout without a
// database, and any CI job that starts no database, stays green.
//
// The tests themselves live in tests/postgres/*.test.mjs and are plain
// node:test; this wrapper only decides whether to run them.
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";

const dir = "tests/postgres";

if (!process.env.DATABASE_URL && process.env.REQUIRE_DB) {
  console.error("postgres: REQUIRE_DB is set but DATABASE_URL is not - refusing to skip (#160)");
  process.exit(1);
}
if (!process.env.DATABASE_URL) {
  console.log("postgres: SKIP - DATABASE_URL is not set, Postgres-backed tests skipped");
  process.exit(0);
}

let target;
try {
  const url = new URL(process.env.DATABASE_URL);
  target = `${url.hostname}:${url.port || 5432}${url.pathname}`;
} catch {
  console.error("postgres: DATABASE_URL is not a valid URL");
  process.exit(1);
}

const files = readdirSync(dir)
  .filter((name) => name.endsWith(".test.mjs"))
  .sort()
  .map((name) => `${dir}/${name}`);
if (files.length === 0) {
  console.error(`postgres: no *.test.mjs found in ${dir}`);
  process.exit(1);
}

console.log(`postgres: DATABASE_URL is set (${target}) - running ${files.length} test file(s)`);
const result = spawnSync(process.execPath, ["--test", ...files], { stdio: "inherit" });
process.exit(result.status ?? 1);
