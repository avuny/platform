import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// The class behind #403's worst defect. `auth_identity_identifiers.id` is NOT NULL
// with no default, the add insert never supplied one, and every add failed 23502
// on the real schema while every memory test passed - because the in-memory twin
// generates ids for itself. Postgres catches it only for methods that have a case
// there, so the shape needs a check that runs without a database.
//
// Two rules, both static:
// 1. every `insert into` a migrated auth table supplies each NOT NULL column that
//    has no default, checked against the migration rather than against a list;
// 2. a store method that writes has at least one real-Postgres case, with the
//    current gaps pinned so a new one cannot appear quietly.
//
// This is a guard, not a type checker: it reads the SQL text of both sides. A
// value passed through a variable, a column list built at runtime, or a raw
// query outside `drizzle/store.ts` is outside what it can see, and those are the
// known limits. So is a later migration that ADDs a NOT NULL column without a
// default: the schema reader takes CREATE TABLE, and an ALTER would need the
// same treatment on the day someone writes one.

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, "../../../..");
const migrationsDir = join(repoRoot, "products/erp/packages/db/drizzle");
const packageSrc = join(here, "..");

type Column = { name: string; notNull: boolean; hasDefault: boolean };
type Site = { file: string; line: number; table: string; columns: string[] };

// The migration is the authority for what an insert must supply. Reading it
// rather than duplicating a column list means a new NOT NULL column without a
// default starts failing this test on the day it lands.
function readSchema(dir: string): Map<string, Column[]> {
  const schema = new Map<string, Column[]>();
  for (const name of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    const sql = readFileSync(join(dir, name), "utf8");
    const tableRe = /CREATE TABLE (?:IF NOT EXISTS )?"?(\w+)"?\s*\(([\s\S]*?)\n\);/g;
    let match: RegExpExecArray | null;
    while ((match = tableRe.exec(sql)) !== null) {
      const columns = schema.get(match[1]) ?? [];
      for (const raw of match[2].split("\n")) {
        const line = raw.trim().replace(/,$/, "");
        if (!line || /^(CONSTRAINT|PRIMARY KEY|UNIQUE|FOREIGN KEY|CHECK)\b/.test(line)) continue;
        const column = /^"(\w+)"\s+([\s\S]+)$/.exec(line);
        if (!column) continue;
        const rest = column[2].toUpperCase();
        columns.push({
          name: column[1],
          notNull: rest.includes("NOT NULL"),
          hasDefault: rest.includes("DEFAULT") || rest.includes("GENERATED"),
        });
      }
      schema.set(match[1], columns);
    }
  }
  return schema;
}

function requiredColumns(schema: Map<string, Column[]>): Map<string, string[]> {
  const required = new Map<string, string[]>();
  for (const [table, columns] of schema) {
    required.set(
      table,
      columns.filter((c) => c.notNull && !c.hasDefault).map((c) => c.name),
    );
  }
  return required;
}

function sourceFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) sourceFiles(path, acc);
    else if (path.endsWith(".ts") && !path.endsWith(".test.ts")) acc.push(path);
  }
  return acc;
}

// `insert into <table> (a, b) values (...)` - the column list is what the database
// checks, so that is what this reads. A drizzle builder call is outside the guard;
// every auth write goes through the SQL form today.
function insertSites(text: string, tables: Map<string, Column[]>, label = ""): Site[] {
  const sites: Site[] = [];
  const re = /insert\s+into\s+"?(\w+)"?\s*\(([^)]*)\)/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    if (!tables.has(match[1])) continue;
    sites.push({
      file: label,
      line: text.slice(0, match.index).split("\n").length,
      table: match[1],
      columns: match[2].split(",").map((c) => c.trim().replace(/"/g, "")).filter(Boolean),
    });
  }
  return sites;
}

function missingColumns(site: Site, required: Map<string, string[]>): string[] {
  return (required.get(site.table) ?? []).filter((c) => !site.columns.includes(c));
}

describe("every insert matches the migrated schema", () => {
  const schema = readSchema(migrationsDir);
  const required = requiredColumns(schema);

  it("reads the real schema, not an empty or partial one", () => {
    // A parser that silently matches nothing would make every case below pass.
    expect(schema.size).toBeGreaterThanOrEqual(10);
    expect(required.get("auth_identity_identifiers")).toContain("id");
    expect(required.get("auth_audit_events")).toContain("row_hash");
  });

  it("finds the insert sites it is supposed to be checking", () => {
    const files = sourceFiles(packageSrc);
    const sites = files.flatMap((file) =>
      insertSites(readFileSync(file, "utf8"), schema, file.slice(repoRoot.length + 1)),
    );
    // A floor, not an exact count: adding an insert must not fail this case, but
    // a broken scan that finds none must.
    expect(files.length).toBeGreaterThan(20);
    expect(sites.length).toBeGreaterThanOrEqual(10);
  });

  it("supplies every NOT NULL column that has no default", () => {
    const violations = sourceFiles(packageSrc).flatMap((file) => {
      const label = file.slice(repoRoot.length + 1);
      return insertSites(readFileSync(file, "utf8"), schema, label)
        .map((site) => ({ site, missing: missingColumns(site, required) }))
        .filter((entry) => entry.missing.length > 0)
        .map((entry) => `${entry.site.file}:${entry.site.line} ${entry.site.table} missing ${entry.missing.join(",")}`);
    });
    expect(violations).toEqual([]);
  });

  it("flags an insert that omits a required column", () => {
    // The case above passes when the checker finds nothing, which is also what a
    // broken checker does. This one proves it bites: the shape of the #403 defect,
    // with the id left out.
    const text = `
      insert into auth_identity_identifiers
        (identity_id, type, value_normalised, is_primary, verified_at, created_at)
      values ($1, 'email', 'x@example.test', false, null, now())
    `;
    const [site] = insertSites(text, schema, "fixture");
    expect(site).toBeDefined();
    expect(missingColumns(site, required)).toEqual(["id"]);
  });
});

describe("a store method that writes has a real-Postgres case", () => {
  const storeSource = readFileSync(join(here, "store.ts"), "utf8");
  const postgresSuites = ["drizzle/race.test.ts", "drizzle/provider-links.test.ts", "drizzle/timing-oracle.test.ts", "auth-postgres.test.ts"]
    .map((file) => join(packageSrc, file))
    .filter((file) => {
      try {
        readFileSync(file);
        return true;
      } catch {
        return false;
      }
    });
  const postgresText = postgresSuites.map((file) => readFileSync(file, "utf8")).join("\n");

  function writingMethods(): string[] {
    const bodies = storeSource.split(/\n    async /).slice(1);
    const writers: string[] = [];
    for (const body of bodies) {
      const name = /^(\w+)\(/.exec(body)?.[1];
      if (!name) continue;
      if (/insert\s+into|update\s+\w+\s+set|delete\s+from/i.test(body)) writers.push(name);
    }
    return writers;
  }

  // The gaps that exist today. Pinning them keeps the rule honest: a new writing
  // method without a Postgres case changes this list and fails, while the known
  // debt does not have to be paid to keep the guard.
  const KNOWN_WITHOUT_POSTGRES = [
    "releaseThrottle",
    "clearThrottle",
    "retireRefreshToken",
    "revokeSession",
    "revokeAllSessions",
    "touchLastSignIn",
    "reserveSend",
    "releaseSend",
    "incrementAttempts",
    "consumeChallenge",
    "consumeProof",
  ];

  it("finds the writing methods", () => {
    // Named methods that exist on this branch, not ones I remember from another:
    // the first version asserted a method that lives on an unmerged branch and
    // failed on the head it was pushed to (job 163836141051).
    expect(writingMethods().length).toBeGreaterThanOrEqual(20);
    expect(writingMethods()).toContain("createSession");
    expect(writingMethods()).toContain("removeIdentifierGuarded");
    expect(writingMethods()).toContain("reserveThrottle");
    // And the classifier must not call a read a write: these two only select.
    expect(writingMethods()).not.toContain("getIdentity");
    expect(writingMethods()).not.toContain("findIdentifier");
  });

  it("has no writing method outside the pinned gaps", () => {
    const uncovered = writingMethods().filter(
      (name) => !new RegExp(`\\.\\s*${name}\\s*\\(`).test(postgresText),
    );
    expect(uncovered.sort()).toEqual([...KNOWN_WITHOUT_POSTGRES].sort());
  });
});
