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
// The guard fails closed. Everything it cannot parse is a finding, not a skip: an
// unreadable CREATE TABLE, a column line it does not consume, an insert with no
// column list, an ALTER that adds a column, and a statement shape it does not
// handle all fail the run. A skip reads as clean, which is the one failure a guard
// cannot report on itself.
//
// This is a guard, not a type checker. Still outside it, named rather than
// implied: a column list built at runtime, a raw query outside `drizzle/store.ts`,
// and a write two calls deep behind a helper (the walk is one level).

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, "../../../..");
const migrationsDir = join(repoRoot, "products/erp/packages/db/drizzle");
const packageSrc = join(here, "..");

type Column = { name: string; notNull: boolean; hasDefault: boolean };
type Site = { file: string; line: number; table: string; columns: string[] | null };

type ParsedSchema = {
  tables: Map<string, Column[]>;
  createTableCount: number;
  unparsedColumnLines: string[];
  alterAdds: string[];
};

function readSchema(dir: string): ParsedSchema {
  const tables = new Map<string, Column[]>();
  const unparsedColumnLines: string[] = [];
  const alterAdds: string[] = [];
  let createTableCount = 0;

  for (const name of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    const sql = readFileSync(join(dir, name), "utf8");
    createTableCount += (sql.match(/CREATE TABLE (?:IF NOT EXISTS )?"?\w+"?\s*\(/g) ?? []).length;

    // Any ALTER that adds a column stops the run until the reader handles it. The
    // migrations use ALTER only for constraints today, so this is a tripwire for
    // the first migration that adds a NOT NULL column without a default - the
    // exact case this guard exists to catch.
    for (const statement of sql.match(/ALTER TABLE[^;]*;/gi) ?? []) {
      if (/ADD\s+CONSTRAINT/i.test(statement)) continue;
      if (/ADD\s+(?:COLUMN\s+)?"?\w+"?/i.test(statement)) alterAdds.push(`${name}: ${statement.trim().slice(0, 60)}`);
    }

    // Tolerant of the closing paren's indentation and of unquoted names; the
    // count assertion below is what proves the tolerance is enough.
    const tableRe = /CREATE TABLE (?:IF NOT EXISTS )?"?(\w+)"?\s*\(([\s\S]*?)\n\s*\);/g;
    let match: RegExpExecArray | null;
    while ((match = tableRe.exec(sql)) !== null) {
      const columns = tables.get(match[1]) ?? [];
      for (const raw of match[2].split("\n")) {
        const line = raw.trim().replace(/,$/, "");
        if (!line || /^(CONSTRAINT|PRIMARY KEY|UNIQUE|FOREIGN KEY|CHECK)\b/.test(line)) continue;
        const column = /^"?(\w+)"?\s+([\s\S]+)$/.exec(line);
        if (!column) {
          unparsedColumnLines.push(`${name}: ${line.slice(0, 60)}`);
          continue;
        }
        const rest = column[2].toUpperCase();
        columns.push({
          name: column[1],
          notNull: rest.includes("NOT NULL"),
          hasDefault: rest.includes("DEFAULT") || rest.includes("GENERATED"),
        });
      }
      tables.set(match[1], columns);
    }
  }

  return { tables, createTableCount, unparsedColumnLines, alterAdds };
}

function requiredColumns(tables: Map<string, Column[]>): Map<string, string[]> {
  const required = new Map<string, string[]>();
  for (const [table, columns] of tables) {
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

// Matches the table first and the column list second, so an insert without a
// column list is a site with `columns: null` - a finding - rather than a line that
// quietly does not match.
function insertSites(text: string, tables: Map<string, Column[]>, label = ""): Site[] {
  const sites: Site[] = [];
  const re = /insert\s+into\s+"?(\w+)"?(\s*\(([^)]*)\))?/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    if (!tables.has(match[1])) continue;
    sites.push({
      file: label,
      line: text.slice(0, match.index).split("\n").length,
      table: match[1],
      columns:
        match[3] === undefined
          ? null
          : match[3].split(",").map((c) => c.trim().replace(/"/g, "")).filter(Boolean),
    });
  }
  return sites;
}

function problemsWith(site: Site, required: Map<string, string[]>): string[] {
  const where = `${site.file}:${site.line} ${site.table}`;
  if (site.columns === null) return [`${where} has no column list`];
  return (required.get(site.table) ?? [])
    .filter((c) => !site.columns?.includes(c))
    .map((c) => `${where} missing ${c}`);
}

describe("every insert matches the migrated schema", () => {
  const parsed = readSchema(migrationsDir);
  const required = requiredColumns(parsed.tables);

  it("parses every CREATE TABLE and every column line in the migrations", () => {
    // The pin is against the input, not against a number: a table the reader
    // misses, or a column line it does not consume, fails here rather than
    // silently shrinking what the next case requires.
    expect(parsed.createTableCount).toBeGreaterThanOrEqual(10);
    expect(parsed.tables.size).toBe(parsed.createTableCount);
    expect(parsed.unparsedColumnLines).toEqual([]);
  });

  it("has no ALTER that adds a column the reader does not handle", () => {
    expect(parsed.alterAdds).toEqual([]);
  });

  it("knows the required columns of the tables this class touched", () => {
    expect(required.get("auth_identity_identifiers")).toContain("id");
    expect(required.get("auth_audit_events")).toContain("row_hash");
  });

  it("finds the insert sites it is supposed to be checking", () => {
    const files = sourceFiles(packageSrc);
    const sites = files.flatMap((file) =>
      insertSites(readFileSync(file, "utf8"), parsed.tables, file.slice(repoRoot.length + 1)),
    );
    expect(files.length).toBeGreaterThan(20);
    expect(sites.length).toBeGreaterThanOrEqual(10);
  });

  it("supplies every NOT NULL column that has no default, and lists its columns", () => {
    const problems = sourceFiles(packageSrc).flatMap((file) => {
      const label = file.slice(repoRoot.length + 1);
      return insertSites(readFileSync(file, "utf8"), parsed.tables, label).flatMap((site) =>
        problemsWith(site, required),
      );
    });
    expect(problems).toEqual([]);
  });

  it("flags an insert that omits a required column", () => {
    const text = `
      insert into auth_identity_identifiers
        (identity_id, type, value_normalised, is_primary, verified_at, created_at)
      values ($1, 'email', 'x@example.test', false, null, now())
    `;
    const [site] = insertSites(text, parsed.tables, "fixture");
    expect(site).toBeDefined();
    expect(problemsWith(site, required)).toEqual(["fixture:2 auth_identity_identifiers missing id"]);
  });

  it("flags an insert that names no columns at all", () => {
    const [site] = insertSites("insert into auth_identities values ($1, 'active', 1)", parsed.tables, "fixture");
    expect(site).toBeDefined();
    expect(problemsWith(site, required)).toEqual(["fixture:1 auth_identities has no column list"]);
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

  // A renamed suite removes its coverage and the guard fails loudly, which is the
  // right direction; the failure will read as new gaps rather than as one missing
  // file, so the count is asserted below to make that legible.
  it("reads the Postgres suites it depends on", () => {
    expect(postgresSuites.length).toBeGreaterThanOrEqual(3);
  });

  // Comments and skipped cases do not count as coverage: a mention in prose or a
  // call inside `it.skip` says nothing about whether the statement ran.
  function coverageText(): string {
    let text = postgresSuites.map((file) => readFileSync(file, "utf8")).join("\n");
    text = text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    for (const marker of ["it.skip(", "test.skip(", "describe.skip(", "it.todo("]) {
      let index = text.indexOf(marker);
      while (index !== -1) {
        let depth = 0;
        let cursor = text.indexOf("(", index);
        for (; cursor < text.length; cursor += 1) {
          if (text[cursor] === "(") depth += 1;
          else if (text[cursor] === ")") {
            depth -= 1;
            if (depth === 0) break;
          }
        }
        text = text.slice(0, index) + text.slice(cursor + 1);
        index = text.indexOf(marker);
      }
    }
    return text;
  }

  const postgresText = coverageText();

  const WRITE = /insert\s+into|update\s+\w+\s+set|delete\s+from/i;

  // Module-level helpers that write, so a method whose only write is a call to one
  // is still a writing method. `writeAudit` is the one today; without this, an
  // audit-only method would need neither a Postgres case nor a debt entry.
  function writingHelpers(): string[] {
    const helpers: string[] = [];
    for (const match of storeSource.matchAll(/^(?:export\s+)?async function (\w+)\(/gm)) {
      const end = storeSource.indexOf("\n}", match.index);
      const body = storeSource.slice(match.index, end === -1 ? undefined : end);
      if (WRITE.test(body)) helpers.push(match[1]);
    }
    return helpers;
  }

  function writingMethods(): string[] {
    const helpers = writingHelpers();
    const writers = new Set<string>();
    for (const body of storeSource.split(/\n    async /).slice(1)) {
      const name = /^(\w+)\(/.exec(body)?.[1];
      if (!name) continue;
      const direct = WRITE.test(body);
      const viaHelper = helpers.some((helper) => new RegExp(`\\b${helper}\\s*\\(`).test(body));
      if (direct || viaHelper) writers.add(name);
    }
    return [...writers];
  }

  // The gaps that exist today. Pinning them keeps the rule honest: a new writing
  // method without a Postgres case changes this list and fails, and paying one of
  // these items also fails until the name is removed - which is the pin working,
  // not the guard getting in the way.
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

  it("classifies writers by direct SQL and by a call to a writing helper", () => {
    const writers = writingMethods();
    expect(writers.length).toBeGreaterThanOrEqual(20);
    expect(writingHelpers()).toContain("writeAudit");
    expect(writers).toContain("createSession");
    expect(writers).toContain("removeIdentifierGuarded");
    expect(writers).toContain("reserveThrottle");
    expect(writers).not.toContain("getIdentity");
    expect(writers).not.toContain("findIdentifier");
  });

  it("has no writing method outside the pinned gaps", () => {
    const uncovered = writingMethods()
      .filter((name) => !new RegExp(`\\.\\s*${name}\\s*\\(`).test(postgresText))
      .sort();
    expect(uncovered).toEqual([...KNOWN_WITHOUT_POSTGRES].sort());
  });
});
