import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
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
// what each insert site supplies - the authority is the migrated schema, and the
// static parser stays as the fast-tier fallback rather than the truth.
//
// What this file does not do, named rather than implied: it does not prove a
// method was ever exercised (that is the coverage half, which needs the recording
// client), and it reads column lists from `drizzle/store.ts` by scanning the
// statement text, so a list built at runtime is still outside it.
const url = process.env.DATABASE_URL;
const withDatabase = url ? describe : describe.skip;

const here = dirname(fileURLToPath(import.meta.url));
const storeSource = readFileSync(join(here, "store.ts"), "utf8");

// `insert into <table> (...)` with the column list, or `insert into <table>` with
// none. A site whose list this reader cannot see is a finding, not a skip.
const insertSites = () => {
  const sites: { table: string; columns: string[] | null; line: number }[] = [];
  const lineAt = (index: number) => storeSource.slice(0, index).split("\n").length;
  // The column list is read across lines, because the store writes
  // `insert into <table> (` and then the columns on the following lines. A reader
  // that scanned one line at a time reported every one of those as "no column
  // list" - four false findings on the real file at the first CI run (job
  // 165083459350). A statement whose list is genuinely absent still comes back
  // null, which is the finding this check exists for.
  for (const match of storeSource.matchAll(/insert\s+into\s+([a-z_][a-z0-9_]*)\s*(\(([^)]*)\))?/gi)) {
    const columns = match[3]
      ? match[3]
          .split(",")
          .map((column) => column.trim().replace(/["`]/g, ""))
          .filter((column) => column !== "")
      : null;
    sites.push({ table: match[1], columns, line: lineAt(match.index ?? 0) });
  }
  return sites;
};

const AUTH_TABLE = /^auth_/;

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
        findings.push(`store.ts:${site.line} inserts into ${site.table} with no column list`);
        continue;
      }
      const missing = (required.get(site.table) ?? []).filter((column) => !site.columns!.includes(column));
      if (missing.length > 0) {
        findings.push(`store.ts:${site.line} into ${site.table} omits ${missing.join(", ")}`);
      }
    }
    expect(findings).toEqual([]);
  });
});
