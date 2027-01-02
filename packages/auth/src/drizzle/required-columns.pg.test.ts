import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// Issue #417, the first half of the structural slice (#410's boundary named it).
//
// The static guard enumerates the SQL shapes it understands, and five review
// passes each found one more shape it did not: `ADD COLUMN` under a multi-action
// statement, `ALTER COLUMN ... SET NOT NULL`, `IS DISTINCT FROM NULL`,
// `NOT (col IS NULL)`, the `NOTNULL` alias, and then `CHECK (NOT "region" ISNULL)`
// which is still open. That is an enumeration that cannot converge, because each
// pattern is a guess about a grammar.
//
// The database already parsed the SQL. `information_schema.columns` says which
// columns are NOT NULL with no default, in one query, in a form no spelling
// evades. So this file asks Postgres what is required and compares it against
// what each insert site supplies - the authority is the migrated schema.
//
// The static parser this replaces is gone, deleted in the same PR with each of
// its checks mapped to what replaces it. That is a real cost and it is named
// here rather than implied: **there is no fast-tier check of insert against
// schema any more.** Both halves of this slice run only where there is a
// database, so the verify job without `DATABASE_URL` skips them and this file
// proves nothing there.
//
// What this file does not do, named rather than implied:
//
// - It reads NOT NULL and no-default columns. It does **not** read CHECK
//   constraints, so the sixth shape #410 names - `CHECK (NOT "region" ISNULL)`,
//   a check that rejects a NULL the column metadata calls nullable - is outside
//   the query. That class is covered by execution instead: `store-coverage`
//   runs every writing method against this same schema, and a rejected insert
//   fails there. A check that fires only on a branch no case takes would still
//   be missed, and that is the honest boundary.
// - It does not prove a method was ever exercised; that is the coverage half.
// - It reads column lists from `drizzle/store.ts` by scanning the statement
//   text, so a list built at runtime is outside it.
// - Two auth tables have a required column and no raw-SQL insert site in
//   `store.ts`: `auth_provider_links` (seeded directly by a test file, no
//   production writer in this package) and `auth_provider_revocations` (declared
//   in the schema, no writer anywhere in this repo). They are listed by name in
//   the floor test rather than filtered out silently, so a third one cannot
//   appear without a decision.
// - It reads every `.ts` file in `packages/auth`, test files included, which is
//   the inventory the guard it replaces carried. What it still cannot see is a
//   column list built at run time: the reader takes the statement text, so an
//   `insert into ... ${...}` with the list interpolated is not a site it can
//   check. Those come back with no column list and are counted as such rather
//   than passing quietly.
const url = process.env.DATABASE_URL;
const withDatabase = url ? describe : describe.skip;

const here = dirname(fileURLToPath(import.meta.url));
// The whole package, not one file. The guard this replaces walked every `.ts` in
// `packages/auth` and counted test-file insert sites too, and that inventory is
// part of what it proved: a fixture that inserts a row without a required column
// fails at run time only if the case that uses it runs, which is not the same
// claim (advisory 8311709467, F2).
const packageSource = join(here, "..");

// Comments are removed before the scan so a commented-out statement is not
// counted as a site and a `//` inside prose cannot swallow the line after it. The
// `[^:]` guard keeps `https://` from being read as a comment.
const withoutComments = (text: string): string =>
  text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/[^\n]*/g, "$1");

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "node_modules" ? [] : sourceFiles(full);
    return entry.name.endsWith(".ts") ? [full] : [];
  });

type Site = { file: string; table: string; columns: string[] | null; line: number };

// `insert into <table> (...)` with the column list, or `insert into <table>` with
// none. A site whose list this reader cannot see is a finding, not a skip.
const SITE_PATTERN =
  /insert\s+into\s+(?:([a-z_][a-z0-9_]*)\s*\.\s*)?([a-z_][a-z0-9_]*)\s*(\(([^)]*)\))?/gi;

const insertSites = (): Site[] => {
  const sites: Site[] = [];
  for (const file of sourceFiles(packageSource)) {
    const name = relative(packageSource, file);
    // This file carries the pattern as its own text; scanning it would count the
    // pattern itself as a site.
    if (name === join("drizzle", "required-columns.pg.test.ts")) continue;
    const text = withoutComments(readFileSync(file, "utf8"));
    for (const match of text.matchAll(SITE_PATTERN)) {
      const columns = match[4]
        ? match[4]
            .split(",")
            .map((column) => column.trim().replace(/["`]/g, ""))
            .filter((column) => column !== "")
        : null;
      sites.push({
        file: name,
        table: match[2],
        columns,
        line: text.slice(0, match.index ?? 0).split("\n").length,
      });
    }
  }
  return sites;
};

const AUTH_TABLE = /^auth_/;

// The single insert site with no column list at this head: a positional insert,
// which supplies every column in order. Pinned by name so a second one - which
// could be a list built at run time - cannot appear without a decision.
const NO_COLUMN_LIST = new Set(["drizzle/timing-oracle.test.ts"]);

let client: Client;

beforeAll(async () => {
  client = new Client({ connectionString: url });
  await client.connect();
});

afterAll(async () => {
  await client.end();
});

withDatabase("required columns come from the database, not from a spelling list", () => {
  it("reads the NOT NULL, no-default columns for every auth table", async () => {
    const { rows } = await client.query<{
      table_name: string;
      column_name: string;
    }>(
      `select table_name, column_name
         from information_schema.columns
        where table_schema = 'public'
          and table_name like 'auth\\_%'
          and is_nullable = 'NO'
          and column_default is null
        order by table_name, column_name`,
    );
    expect(rows.length).toBeGreaterThan(0);
    const required = new Map<string, string[]>();
    for (const row of rows) {
      required.set(row.table_name, [...(required.get(row.table_name) ?? []), row.column_name]);
    }
    // The class this exists for: the column whose absence made every add fail
    // 23502 on the real schema while every memory test passed.
    expect(required.get("auth_identity_identifiers")).toContain("id");
  });

  it("enumerates the insert sites it checks, and cannot go quiet on an empty set", async () => {
    // A check that iterates an enumeration and asserts "no findings" passes on an
    // empty enumeration. That is the failure mode this whole slice exists to
    // remove, so the floor is pinned: the count is the number of sites in
    // `packages/auth` at this head - source and test files, which is the
    // inventory the retired guard carried - and a change to it fails here rather
    // than silently shrinking what is checked.
    const sites = insertSites();
    expect(sites.length, "the insert-site count is pinned; update the pin deliberately when a site is added or moved").toBe(65);

    // The one site with no column list is a positional insert, which supplies
    // every column in order and so cannot omit a required one. It is pinned by
    // name so a second one cannot appear without a decision - a list built at run
    // time looks the same to this reader and is not safe in the same way.
    const pinned = sites.filter((site) => site.columns === null).map((site) => site.file);
    expect(
      [...new Set(pinned)].sort(),
      "a site with no column list is pinned by file; a runtime-built list looks the same and is not safe",
    ).toEqual([...NO_COLUMN_LIST].sort());

    // And a whole table cannot drop out of the inventory: every auth table that
    // has a required column must be targeted by at least one site.
    const { rows } = await client.query<{ table_name: string }>(
      `select distinct table_name
         from information_schema.columns
        where table_schema = 'public'
          and table_name like 'auth\\_%'
          and is_nullable = 'NO'
          and column_default is null`,
    );
    // Every auth table with a required column must have a raw-SQL insert site in
    // `store.ts`, except the ones listed here with a reason. The list is pinned in
    // both directions: a table that drops out of the sites and is not listed fails,
    // and a listed table that gains a site fails too, so the list cannot rot.
    // `auth_provider_links` was on this list until the inventory widened to the
    // package: its writer is a test-file seed, and reading one file could not see
    // it. That is the finding the wider inventory was supposed to make.
    const NO_RAW_SQL_SITE: Record<string, string> = {
      auth_provider_revocations:
        "declared in schema.ts with no writer anywhere in this repo at this head",
    };
    const targeted = new Set(sites.map((site) => site.table));
    const untargeted = rows
      .map((row) => row.table_name)
      .filter((table) => !targeted.has(table))
      .sort();
    expect(
      untargeted,
      "a table with a required column and no insert site is a finding; add the site, or add it here with a reason",
    ).toEqual(Object.keys(NO_RAW_SQL_SITE).sort());
    for (const table of untargeted) {
      expect(NO_RAW_SQL_SITE[table], `${table} is listed without a reason`).toBeTruthy();
    }
  });

  it("every insert site supplies every required column", async () => {
    const { rows } = await client.query<{
      table_name: string;
      column_name: string;
    }>(
      `select table_name, column_name
         from information_schema.columns
        where table_schema = 'public'
          and table_name like 'auth\\_%'
          and is_nullable = 'NO'
          and column_default is null`,
    );
    const required = new Map<string, string[]>();
    for (const row of rows) {
      required.set(row.table_name, [...(required.get(row.table_name) ?? []), row.column_name]);
    }

    const findings: string[] = [];
    for (const site of insertSites()) {
      if (!AUTH_TABLE.test(site.table)) continue;
      if (site.columns === null) {
        // The positional insert is pinned by name in the floor test above; it
        // supplies every column in order, so it cannot omit a required one.
        if (NO_COLUMN_LIST.has(site.file)) continue;
        findings.push(`${site.file}:${site.line} inserts into ${site.table} with no column list`);
        continue;
      }
      const missing = (required.get(site.table) ?? []).filter((column) => !site.columns!.includes(column));
      if (missing.length > 0) {
        findings.push(`${site.file}:${site.line} into ${site.table} omits ${missing.join(", ")}`);
      }
    }
    expect(findings).toEqual([]);
  });
});
