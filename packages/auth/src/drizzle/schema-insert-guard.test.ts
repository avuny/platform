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
// The standard this file is written to: everything it cannot parse is a finding.
// An unreadable CREATE TABLE, a column line it does not consume, an insert whose
// target it cannot resolve, an insert with no column list, an ALTER that touches a
// column, and a statement shape it does not handle all fail the run. A skip reads
// as clean, which is the one failure a guard cannot report on itself.
//
// Still outside it, named rather than implied: a column list built at runtime, a
// raw query outside `drizzle/store.ts`, and a write more than one call deep behind
// a helper (the walk is one level).

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, "../../../..");
const migrationsDir = join(repoRoot, "products/erp/packages/db/drizzle");
const packageSrc = join(here, "..");

type Column = { name: string; notNull: boolean; hasDefault: boolean };
type Site = { file: string; line: number; table: string; columns: string[] | null; resolved: boolean };

type ParsedSchema = {
  tables: Map<string, Column[]>;
  createTableCount: number;
  unparsedColumnLines: string[];
  alterFindings: string[];
};

// Parenthesised expressions say nothing about whether a column is optional, and
// stripping them first is what stops `CHECK (status <> 'DEFAULT')` from reading as
// a DEFAULT for the column.
function stripParens(text: string): string {
  let current = text;
  for (;;) {
    const next = current.replace(/\([^()]*\)/g, "");
    if (next === current) return current;
    current = next;
  }
}

function readSchema(dir: string): ParsedSchema {
  const tables = new Map<string, Column[]>();
  const unparsedColumnLines: string[] = [];
  const alterFindings: string[] = [];
  let createTableCount = 0;

  for (const name of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    const sql = readFileSync(join(dir, name), "utf8");

    // Counted independently of the reader below: the same regex on both sides
    // could miss the same shape twice and still agree.
    createTableCount += (sql.match(/\bCREATE\s+TABLE\b/gi) ?? []).length;

    // One allowed form, everything else stops the run: ALTER TABLE ... ADD
    // CONSTRAINT ... FOREIGN KEY. A list of forbidden spellings was the wrong
    // shape - it missed RENAME COLUMN, ADD PRIMARY KEY and ADD CONSTRAINT CHECK
    // (col IS NOT NULL) - so the next shape nobody thought of now fails by
    // default instead of passing silently.
    for (const statement of sql.match(/ALTER TABLE[^;]*;/gi) ?? []) {
      const flat = statement.replace(/\s+/g, " ").trim();
      const allowed = /^ALTER TABLE\s+"?\w+"?\s+ADD\s+CONSTRAINT\s+"?\w+"?\s+FOREIGN\s+KEY/i.test(flat);
      if (!allowed) alterFindings.push(`${name}: ${flat.slice(0, 70)}`);
    }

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
        // A DEFAULT belongs to the column only if it is the column's own: an
        // inline comment that mentions the word, or a REFERENCES clause ending
        // ON DELETE SET DEFAULT, is not a default for this column.
        const definition = column[2].replace(/--.*$/, "").replace(/\bREFERENCES\b[\s\S]*$/i, "");
        const rest = stripParens(definition).toUpperCase();
        columns.push({
          name: column[1],
          notNull: rest.includes("NOT NULL"),
          hasDefault: /\bDEFAULT\b/.test(rest) || /\bGENERATED\b/.test(rest),
        });
      }
      tables.set(match[1], columns);
    }
  }

  return { tables, createTableCount, unparsedColumnLines, alterFindings };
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

// The table is matched first, an optional schema qualifier is accepted, and the
// column list is optional - so an insert with no column list, or one into a table
// the schema reader does not know, is a site with a problem rather than a line
// that quietly does not match.
function insertSites(text: string, tables: Map<string, Column[]>, label = ""): Site[] {
  const sites: Site[] = [];
  const re = /insert\s+into\s+(?:"?\w+"?\s*\.\s*)?"?(\w+)"?(\s*\(([^)]*)\))?/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    sites.push({
      file: label,
      line: text.slice(0, match.index).split("\n").length,
      table: match[1],
      columns:
        match[3] === undefined
          ? null
          : match[3].split(",").map((c) => c.trim().replace(/"/g, "")).filter(Boolean),
      resolved: tables.has(match[1]),
    });
  }
  return sites;
}

function problemsWith(site: Site, required: Map<string, string[]>): string[] {
  const where = `${site.file}:${site.line} ${site.table}`;
  if (!site.resolved) return [`${where} targets a table the schema reader does not know`];
  if (site.columns === null) return [`${where} has no column list`];
  return (required.get(site.table) ?? [])
    .filter((c) => !site.columns?.includes(c))
    .map((c) => `${where} missing ${c}`);
}

describe("every insert matches the migrated schema", () => {
  const parsed = readSchema(migrationsDir);
  const required = requiredColumns(parsed.tables);

  it("parses every CREATE TABLE and every column line in the migrations", () => {
    expect(parsed.createTableCount).toBeGreaterThanOrEqual(10);
    expect(parsed.tables.size).toBe(parsed.createTableCount);
    expect(parsed.unparsedColumnLines).toEqual([]);
  });

  it("has no ALTER that touches a column the reader does not handle", () => {
    expect(parsed.alterFindings).toEqual([]);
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

  it("flags an insert into a table the reader does not know", () => {
    const [site] = insertSites("insert into auth_sessionz (id) values ($1)", parsed.tables, "fixture");
    expect(site).toBeDefined();
    expect(problemsWith(site, required)[0]).toContain("does not know");
  });

  it("resolves a schema-qualified insert into a known table instead of skipping it", () => {
    // The name is read past the qualifier, so the insert is checked like any
    // other - and with only `id` given it must come back missing the rest.
    const [site] = insertSites('insert into "public"."auth_sessions" (id) values ($1)', parsed.tables, "fixture");
    expect(site?.table).toBe("auth_sessions");
    expect(site?.resolved).toBe(true);
    expect(problemsWith(site!, required).join(" ")).toContain("missing identity_id");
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
  // right direction; this floor makes that failure legible instead of reading as
  // eleven new gaps.
  it("reads the Postgres suites it depends on", () => {
    expect(postgresSuites.length).toBeGreaterThanOrEqual(3);
  });

  // Comments and skipped cases do not count as coverage: a mention in prose or a
  // call inside `it.skip` says nothing about whether the statement ran.
  // Comment markers inside a string are not comments, and a parenthesis inside a
  // string is not a bracket: both are scanned with strings honoured, or a `)` in a
  // test name silently truncates the block it is inside.
  function stripComments(text: string): string {
    let out = "";
    let index = 0;
    while (index < text.length) {
      const char = text[index];
      if (char === '"' || char === "'" || char === "`") {
        const quote = char;
        out += char;
        index += 1;
        while (index < text.length) {
          out += text[index];
          if (text[index] === "\\") {
            out += text[index + 1] ?? "";
            index += 2;
            continue;
          }
          if (text[index] === quote) {
            index += 1;
            break;
          }
          index += 1;
        }
        continue;
      }
      if (char === "/" && text[index + 1] === "/") {
        while (index < text.length && text[index] !== "\n") index += 1;
        continue;
      }
      if (char === "/" && text[index + 1] === "*") {
        index += 2;
        while (index < text.length && !(text[index] === "*" && text[index + 1] === "/")) index += 1;
        index += 2;
        continue;
      }
      out += char;
      index += 1;
    }
    return out;
  }

  function closingParen(text: string, openIndex: number): number {
    let depth = 0;
    let index = openIndex;
    while (index < text.length) {
      const char = text[index];
      if (char === '"' || char === "'" || char === "`") {
        const quote = char;
        index += 1;
        while (index < text.length) {
          if (text[index] === "\\") {
            index += 2;
            continue;
          }
          if (text[index] === quote) {
            index += 1;
            break;
          }
          index += 1;
        }
        continue;
      }
      if (char === "(") depth += 1;
      else if (char === ")") {
        depth -= 1;
        if (depth === 0) return index;
      }
      index += 1;
    }
    return -1;
  }

  function coverageText(): string {
    let text = stripComments(postgresSuites.map((file) => readFileSync(file, "utf8")).join("\n"));
    const markers = [
      "it.skip(",
      "test.skip(",
      "describe.skip(",
      "it.todo(",
      "xit(",
      "it.concurrent.skip(",
      "test.concurrent.skip(",
      "describe.todo(",
    ];
    for (const marker of markers) {
      let index = text.indexOf(marker);
      while (index !== -1) {
        const close = closingParen(text, text.indexOf("(", index));
        if (close === -1) break;
        text = text.slice(0, index) + text.slice(close + 1);
        index = text.indexOf(marker);
      }
    }
    return text;
  }

  const postgresText = coverageText();

  // Quoted or unquoted table, optional schema qualifier: `update "sessions" set`
  // writes exactly as `update sessions set` does.
  const WRITE = /insert\s+into|update\s+(?:"?\w+"?\s*\.\s*)?"?\w+"?\s+set|delete\s+from/i;

  // Module-level helpers that write, declared as `async function`, as a const
  // arrow, or as a const function expression. A method whose only write is a call
  // to one of these is a writing method; without this, an audit-only method would
  // need neither a Postgres case nor a debt entry.
  function writingHelpers(): string[] {
    const helpers = new Set<string>();
    const declarations = [
      /^(?:export\s+)?async function (\w+)\s*\(/gm,
      /^(?:export\s+)?function (\w+)\s*\(/gm,
      /^(?:export\s+)?const (\w+)\s*=\s*async\b/gm,
      /^(?:export\s+)?const (\w+)\s*=\s*\([^)]*\)\s*=>/gm,
    ];
    for (const declaration of declarations) {
      for (const match of storeSource.matchAll(declaration)) {
        const ends = [storeSource.indexOf("\n}", match.index), storeSource.indexOf("\n};", match.index)]
          .filter((index) => index !== -1);
        const end = ends.length ? Math.min(...ends) : storeSource.length;
        if (WRITE.test(storeSource.slice(match.index, end))) helpers.add(match[1]);
      }
    }
    return [...helpers];
  }

  function writingMethods(): string[] {
    const helpers = writingHelpers();
    const writers = new Set<string>();
    for (const body of storeSource.split(/\n    async /).slice(1)) {
      const name = /^(\w+)\(/.exec(body)?.[1];
      if (!name) continue;
      const viaHelper = helpers.some((helper) => new RegExp(`\\b${helper}\\s*\\(`).test(body));
      if (WRITE.test(body) || viaHelper) writers.add(name);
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
