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

// Which ALTER TABLE statements are allowed on a migrated table. The list is
// narrow on purpose: a statement that changes what an insert must supply - a
// column added, renamed or made NOT NULL - must stop the run, while a statement
// that only adds a constraint does not. Allowing every ADD CONSTRAINT except
// PRIMARY KEY, and except a CHECK that asserts IS NOT NULL, is the line that
// keeps the zero-downtime shape from coming back as silence without blocking
// honest migrations.
function splitTopLevel(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let current = "";
  for (const char of text) {
    if (quote) {
      current += char;
      if (char === quote) quote = null;
      continue;
    }
    if (char === "'" || char === "\"") {
      quote = char;
      current += char;
      continue;
    }
    if (char === "(") depth += 1;
    else if (char === ")") depth -= 1;
    if (char === "," && depth === 0) {
      parts.push(current.trim());
      current = "";
      continue;
    }
    current += char;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

// Two readers need two views of the same text. A template literal is how the
// store writes SQL, so a statement inside one is real; a plain string is how a
// test names that SQL, so `"insert into auth_audit_events"` in an assertion is
// prose, not a site. Blanking the plain strings keeps offsets and line numbers
// and leaves templates intact - and blanking everything gives the code-only view
// used to decide whether a method is called.
function blankStrings(text: string, mode: "plain" | "all"): string {
  let out = "";
  let index = 0;
  while (index < text.length) {
    const char = text[index];
    if (char !== '"' && char !== "'" && char !== "`") {
      out += char;
      index += 1;
      continue;
    }
    const quote = char;
    const keep = quote === "`" && mode === "plain";
    out += char;
    index += 1;
    while (index < text.length) {
      const inner = text[index];
      if (inner === "\\") {
        out += keep ? inner + (text[index + 1] ?? "") : "  ";
        index += 2;
        continue;
      }
      if (inner === quote) {
        out += quote;
        index += 1;
        break;
      }
      out += keep ? inner : inner === "\n" ? "\n" : " ";
      index += 1;
    }
  }
  return out;
}

// A CHECK that asserts a column is not null changes what an insert must supply,
// whichever way it is spelled: IS NOT NULL, IS DISTINCT FROM NULL, a NOT around
// an IS NULL test, and any of those with parentheses around the column. IS NOT
// DISTINCT FROM NULL is the opposite assertion (the column must be null) and does
// not stop the run.
function assertsNotNull(checkBody: string): boolean {
  const flat = checkBody.replace(/\s+/g, " ");
  if (/\bIS\s+NOT\s+NULL\b/i.test(flat)) return true;
  if (/\bIS\s+DISTINCT\s+FROM\s+NULL\b/i.test(flat)) return true;
  if (/\bNOT\b[^,]*\bIS\s+NULL\b/i.test(flat)) return true;
  // Postgres spells the same assertions as single words: NOTNULL is not-null,
  // ISNULL is null. Only the first stops the run.
  if (/\bNOTNULL\b/i.test(flat)) return true;
  return false;
}

function alterProblem(statement: string): string | null {
  const flat = statement.replace(/\s+/g, " ").trim().replace(/;$/, "");
  // ONLY is what pg_dump emits and it changes nothing about the statement; drizzle
  // does not write it, so stopping on it would block an honest migration.
  const target = /^ALTER TABLE\s+(?:IF\s+EXISTS\s+)?(?:ONLY\s+)?(?:"?\w+"?\s*\.\s*)?"?\w+"?/i.exec(flat);
  if (!target) return flat;
  const rest = flat.slice(target[0].length).trim();
  // Every action in the statement has to be allowed, not just the first: a
  // DROP CONSTRAINT followed by an ADD COLUMN, or an allowed constraint followed
  // by ALTER COLUMN ... SET NOT NULL, would otherwise ride through on the first
  // action's answer and leave a NOT NULL column out of the schema map.
  for (const action of splitTopLevel(rest)) {
    if (/^DROP\s+CONSTRAINT\b/i.test(action)) continue;
    const addConstraint = /^ADD\s+CONSTRAINT\b/i.exec(action);
    if (!addConstraint) return flat;
    const body = action.slice(addConstraint[0].length).trim();
    if (/^"?\w+"?\s+PRIMARY\s+KEY\b/i.test(body)) return flat;
    if (/\bCHECK\b/i.test(body) && assertsNotNull(body)) return flat;
  }
  return null;
}

function parseSchemaText(sql: string, name: string) {
  const tables = new Map<string, Column[]>();
  const unparsedColumnLines: string[] = [];
  const alterFindings: string[] = [];
  let createTableCount = 0;

  // Counted independently of the reader below: the same regex on both sides
  // could miss the same shape twice and still agree.
  createTableCount += (sql.match(/\bCREATE\s+TABLE\b/gi) ?? []).length;

  // `ALTER` and `TABLE` may be separated by any whitespace, newlines included.
  for (const statement of sql.match(/ALTER\s+TABLE[\s\S]*?;/gi) ?? []) {
    const problem = alterProblem(statement);
    if (problem) alterFindings.push(`${name}: ${problem.slice(0, 70)}`);
  }

  const tableRe = /CREATE\s+TABLE\s+(?:IF NOT EXISTS )?"?(\w+)"?\s*\(([\s\S]*?)\n\s*\);/g;
  let match: RegExpExecArray | null;
  while ((match = tableRe.exec(sql)) !== null) {
    const columns = tables.get(match[1]) ?? [];
    // Split on top-level commas, not on newlines: two column declarations on
    // one line are two columns, and a declaration that spans lines is one.
    for (const raw of splitTopLevel(match[2])) {
      const line = raw.replace(/\s+/g, " ").trim().replace(/,$/, "");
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

  return { tables, createTableCount, unparsedColumnLines, alterFindings };
}

function readSchema(dir: string): ParsedSchema {
  const tables = new Map<string, Column[]>();
  const unparsedColumnLines: string[] = [];
  const alterFindings: string[] = [];
  let createTableCount = 0;

  for (const name of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    const parsedFile = parseSchemaText(readFileSync(join(dir, name), "utf8"), name);
    for (const [table, columns] of parsedFile.tables) tables.set(table, columns);
    createTableCount += parsedFile.createTableCount;
    unparsedColumnLines.push(...parsedFile.unparsedColumnLines);
    alterFindings.push(...parsedFile.alterFindings);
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

// Every .ts file in the package, tests included. #407's acceptance scope counts
// inserts in test files too, and a test that writes an auth table wrongly is the
// same defect as a store that does. The single exclusion is this file, whose
// fixtures are deliberately broken text.
const GUARD_FILE = fileURLToPath(import.meta.url);

function sourceFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) sourceFiles(path, acc);
    else if (path.endsWith(".ts") && path !== GUARD_FILE) acc.push(path);
  }
  return acc;
}

function countTsFiles(dir: string): number {
  let total = 0;
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) total += countTsFiles(path);
    else if (path.endsWith(".ts")) total += 1;
  }
  return total;
}

// `insert into` built at runtime - a concatenation or an interpolated target or
// column list - produces no literal site, so it has to be a finding of its own
// rather than a line the regex quietly does not match.
function dynamicInsertFindings(text: string, label: string): string[] {
  const findings: string[] = [];
  const line = (index: number) => text.slice(0, index).split("\n").length;

  // Direct shapes: an interpolated target or column list, or a concatenation
  // that starts from the literal words. These catch the obvious cases.
  for (const match of text.matchAll(/insert\s+into[^`\n]{0,160}\$\{/gi)) {
    findings.push(`${label}:${line(match.index ?? 0)} builds its insert at runtime`);
  }
  for (const match of text.matchAll(/insert\s+into[^\n]{0,120}(?:"\s*\+|'\s*\+|`\s*\+)/gi)) {
    findings.push(`${label}:${line(match.index ?? 0)} concatenates its insert`);
  }

  // The shapes above are text patterns, and a text pattern can always be walked
  // around by building the statement in pieces: `const prefix = "insert into "`
  // then `prefix + table`. So the rule that actually holds is the sink: SQL
  // execution in this package must be handed a literal, and anything else fails
  // closed. A statement assembled in a variable cannot be checked by a reader
  // that only reads literals, so it must not reach a sink.
  for (const match of text.matchAll(/\bsql\.raw\s*\(\s*([^)]{0,200})/gi)) {
    const argument = match[1].trim();
    if (!argument.startsWith("`")) {
      findings.push(`${label}:${line(match.index ?? 0)} passes a non-literal statement to sql.raw`);
    }
  }
  for (const match of text.matchAll(/\.(?:query|execute)\s*\(\s*([^)]{0,200})/gi)) {
    const argument = match[1].trim();
    // A literal here is a quoted string or a tagged template (`sql\`...\``), which
    // is how the store writes every statement. Anything else - a variable, a
    // concatenation, a call result - cannot be read, so it fails closed.
    const literal =
      argument.startsWith("`") ||
      argument.startsWith('"') ||
      argument.startsWith("'") ||
      /^[A-Za-z_$][\w$]*\s*`/.test(argument);
    if (!literal) {
      findings.push(`${label}:${line(match.index ?? 0)} executes a statement that is not a literal`);
    }
  }
  return findings;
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
      line: text.slice(0, match.index ?? 0).split("\n").length,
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

// Skipped, todo and conditional tests do not count as coverage, and a test that
// is skipped can hide the one that would have called the method. This runs on the
// code-only view: a string containing `it.skip(` is prose, and treating it as
// syntax is how the parenthesis inside that string deleted real test code.
// Conditional and chained skips cannot be removed safely by a text view: the
// modifier is a method on the result of a chain, so removing the call leaves the
// body behind and the coverage count would be wrong in the other direction. They
// fail closed instead - if a suite starts using one, the guard says so and a
// person decides, rather than quietly counting a test that may not run.
function conditionalSkipFindings(text: string): string[] {
  return [...text.matchAll(/\bskipIf\s*\(|\)\s*\.\s*(?:skip|todo)\s*\(/g)].map(
    (match) => `${text.slice(0, match.index ?? 0).split("\n").length}`,
  );
}

// A call counts only when it sits inside a test body. The suite-wide text search
// counted a method named in an unused helper, a comment-free string or any other
// place that never runs; the body is what executes.
function testBodies(codeOnly: string): string[] {
  const bodies: string[] = [];
  for (const marker of ["it(", "test(", "it.concurrent(", "test.concurrent("]) {
    let index = codeOnly.indexOf(marker);
    while (index !== -1) {
      // Skip `it.skip(`-style prefixes already removed by removeSkippedBlocks, and
      // skip a match that is part of a longer identifier (e.g. `wait(`).
      const before = codeOnly[index - 1] ?? "";
      if (!/[\w$.]/.test(before)) {
        const open = codeOnly.indexOf("(", index);
        const close = closingParen(codeOnly, open);
        if (close !== -1) bodies.push(codeOnly.slice(open, close + 1));
      }
      index = codeOnly.indexOf(marker, index + marker.length);
    }
  }
  return bodies;
}

function removeSkippedBlocks(text: string): string {
  const markers = [
    "it.skip(",
    "test.skip(",
    "describe.skip(",
    "it.skipIf(",
    "test.skipIf(",
    "describe.skipIf(",
    "it.todo(",
    "xit(",
    "it.concurrent.skip(",
    "test.concurrent.skip(",
    "describe.todo(",
      // `it.each([...]).skip(` and friends: the modifier is a method on the
      // result of the chain, so the marker is the call itself.
    ").skip(",
    ").todo(",
  ];
  let current = text;
  for (const marker of markers) {
    let index = current.indexOf(marker);
    while (index !== -1) {
      const close = closingParen(current, current.indexOf("(", index));
      if (close === -1) break;
      current = current.slice(0, index) + current.slice(close + 1);
      index = current.indexOf(marker);
    }
  }
  return current;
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

  it("allows constraint-only ALTERs and stops on anything that changes a column", () => {
    // Allowed: they cannot change what an insert must supply.
    for (const statement of [
      'ALTER TABLE "auth_sessions" ADD CONSTRAINT "fk" FOREIGN KEY ("identity_id") REFERENCES "public"."auth_identities"("id");',
      'ALTER TABLE "public"."auth_sessions" ADD CONSTRAINT "u" UNIQUE ("id");',
      'ALTER TABLE IF EXISTS "auth_sessions" ADD CONSTRAINT "c" CHECK (length("ip") > 0);',
      'ALTER TABLE "auth_sessions" DROP CONSTRAINT "fk";',
      // The opposite assertion: the column must be null, so nothing about what an
      // insert has to supply changes.
      'ALTER TABLE "auth_sessions" ADD CONSTRAINT "null_only" CHECK ("region" IS NOT DISTINCT FROM NULL);',
      'ALTER TABLE "auth_sessions" ADD CONSTRAINT "null_only2" CHECK ("region" ISNULL);',
      'ALTER TABLE ONLY "auth_sessions" ADD CONSTRAINT "fk2" FOREIGN KEY ("identity_id") REFERENCES "public"."auth_identities"("id");',
    ]) {
      expect(alterProblem(statement)).toBeNull();
    }
    // Stopped: each one changes a column, or asserts NOT NULL without a rewrite.
    for (const statement of [
      'ALTER TABLE "auth_sessions" ADD PRIMARY KEY ("id");',
      'ALTER TABLE "auth_sessions" ADD CONSTRAINT "pk" PRIMARY KEY ("id");',
      'ALTER TABLE "auth_sessions" RENAME COLUMN "ip" TO "ip_address";',
      'ALTER TABLE "auth_sessions" ADD COLUMN "region" text;',
      'ALTER TABLE "auth_sessions" ADD CONSTRAINT "nn" CHECK ("region" IS NOT NULL);',
      'ALTER TABLE "auth_sessions" ADD CONSTRAINT "nn2" CHECK (("region") IS NOT NULL);',
      'ALTER TABLE "auth_sessions" ADD CONSTRAINT "nn3" CHECK ("region" IS DISTINCT FROM NULL);',
      'ALTER TABLE "auth_sessions" ADD CONSTRAINT "nn4" CHECK (NOT ("region" IS NULL));',
      'ALTER TABLE "auth_sessions" ADD CONSTRAINT "nn5" CHECK ("region" NOTNULL);',
      // A multi-action statement is decided by every action, not the first.
      'ALTER TABLE "auth_sessions" DROP CONSTRAINT "fk", ADD COLUMN "region" text;',
      'ALTER TABLE "auth_sessions" ADD CONSTRAINT "u" UNIQUE ("id"), ALTER COLUMN "ip" SET NOT NULL;',
    ]) {
      expect(alterProblem(statement)).not.toBeNull();
    }
  });

  it("knows the required columns of the tables this class touched", () => {
    expect(required.get("auth_identity_identifiers")).toContain("id");
    expect(required.get("auth_audit_events")).toContain("row_hash");
  });

  it("finds an ALTER whose keywords are split across lines", () => {
    const sql = "ALTER\n  TABLE auth_sessions\n  ADD COLUMN region text NOT NULL;\n";
    const parsedText = parseSchemaText(sql, "fixture.sql");
    expect(parsedText.alterFindings).toHaveLength(1);
    const allowed = "ALTER\tTABLE auth_sessions\n  ADD CONSTRAINT u UNIQUE (id);\n";
    expect(parseSchemaText(allowed, "fixture.sql").alterFindings).toEqual([]);
  });

  it("parses two column declarations on one line, and flags an insert that omits the second", () => {
    // The shape the newline reader lost: one line, two columns, no unparsed
    // line, table count unchanged - so the missing column passed in silence.
    const sql = "CREATE TABLE auth_future (\n  id uuid NOT NULL, tenant_id uuid NOT NULL\n);\n";
    const parsedText = parseSchemaText(sql, "fixture.sql");
    expect(parsedText.unparsedColumnLines).toEqual([]);
    expect(parsedText.tables.get("auth_future")?.map((column) => column.name)).toEqual(["id", "tenant_id"]);
    const requiredHere = requiredColumns(parsedText.tables);
    expect(requiredHere.get("auth_future")).toEqual(["id", "tenant_id"]);
    const [site] = insertSites("insert into auth_future (id) values ($1)", parsedText.tables, "fixture");
    expect(problemsWith(site!, requiredHere)).toEqual(["fixture:1 auth_future missing tenant_id"]);
  });

  it("finds the insert sites it is supposed to be checking, pinned by category", () => {
    const files = sourceFiles(packageSrc);
    const sites = files.flatMap((file) =>
      insertSites(
        blankStrings(stripComments(readFileSync(file, "utf8")), "plain"),
        parsed.tables,
        file.slice(repoRoot.length + 1),
      ),
    );
    // Pinned separately so a partial inventory cannot pass: the store's own
    // writes, and the SQL the test suites exercise. A test that writes an auth
    // table wrongly is the same defect as a store that does.
    const sourceSites = sites.filter((site) => !site.file.endsWith(".test.ts"));
    const testSites = sites.filter((site) => site.file.endsWith(".test.ts"));
    // Structural, not a magic number: every .ts file in the package except this
    // one is scanned, so a partial inventory fails. The site counts are floors
    // rather than equalities because the base branch grows under this PR - dev's
    // own suites add sites, and a pin that moves with someone else's merge is a
    // pin that fails for the wrong reason.
    const allTsFiles = countTsFiles(packageSrc);
    expect(files.length).toBe(allTsFiles - 1);
    expect(sourceSites.length).toBeGreaterThanOrEqual(15);
    expect(testSites.length).toBeGreaterThanOrEqual(30);
  });

  it("fails closed on an insert assembled in pieces, not only on a literal pattern", () => {
    const cases = [
      'const prefix = "insert into ";\nconst statement = prefix +\n  tableName + " (id) VALUES ($1)";\nawait sql.raw(statement);',
      'const verb = "insert";\nconst head = verb + " into auth_sessions";\nawait client.query(head, []);',
      'const statement = `insert into auth_sessions (id) values ($1)`;\nawait sql.raw(statement);',
    ];
    for (const text of cases) {
      expect(dynamicInsertFindings(text, "fixture").length).toBeGreaterThan(0);
    }
    // The literal tagged template the store actually uses keeps working.
    expect(dynamicInsertFindings("await sql.raw(`insert into auth_sessions (id) values ($1)`);", "fixture")).toEqual([]);
  });

  it("flags an insert whose target or columns are built at runtime", () => {
    const cases = [
      'const q = `insert into ${table} (${columns}) values (1)`;',
      'const q = "insert into auth_sessions " + columns + " values (1)";',
    ];
    for (const text of cases) {
      expect(dynamicInsertFindings(text, "fixture")).toHaveLength(1);
    }
    expect(dynamicInsertFindings("const q = `insert into auth_sessions (id) values ($1)`;", "fixture")).toEqual([]);
  });

  it("has no insert built at runtime in the package source", () => {
    const findings = sourceFiles(packageSrc).flatMap((file) => {
      const label = file.slice(repoRoot.length + 1);
      return dynamicInsertFindings(stripComments(readFileSync(file, "utf8")), label);
    });
    expect(findings).toEqual([]);
  });

  it("supplies every NOT NULL column that has no default, and lists its columns", () => {
    const problems = sourceFiles(packageSrc).flatMap((file) => {
      const label = file.slice(repoRoot.length + 1);
      const text = blankStrings(stripComments(readFileSync(file, "utf8")), "plain");
      return insertSites(text, parsed.tables, label).flatMap((site) => problemsWith(site, required));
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
  // The coverage view is code only: comments, skipped blocks and - crucially -
  // the contents of every string and template. A method named in a test title or
  // an assertion string is not a method that ran.
  function coverageText(): string {
    // Blank the literals FIRST. A string containing `it.skip(` is prose, and
    // searching markers on the raw text let the parenthesis inside that string
    // delete the real test code that followed it.
    const codeOnly = blankStrings(
      stripComments(postgresSuites.map((file) => readFileSync(file, "utf8")).join("\n")),
      "all",
    );
    return removeSkippedBlocks(codeOnly);
  }

  const postgresText = coverageText();

  it("a skip marker inside a string cannot delete a real test call", () => {
    const text = [
      "const note = \"it.skip( this is prose, not a test \";",
      "it(\"a real case\", async () => {",
      "  await store.removeIdentifierGuarded(one, two, three);",
      "});",
    ].join("\n");
    const view = removeSkippedBlocks(blankStrings(text, "all"));
    expect(view).toContain(".removeIdentifierGuarded(");
  });

  it("fails closed on a conditional or chained skip instead of counting it", () => {
    for (const text of [
      "it.skipIf(flag)(\"name\", async () => { await store.consumeProof(x); });",
      "it.each([1, 2]).skip(\"name\", async () => { await store.consumeProof(x); });",
    ]) {
      expect(conditionalSkipFindings(blankStrings(text, "all")).length).toBe(1);
    }
  });

  it("does not count a method mention that is outside any test body", () => {
    const code = [
      "function unusedHelper(store) { return store.retireRefreshToken(one); }",
      'it("a real case", async () => { await store.revokeSession(one); });',
    ].join("\n");
    const bodies = testBodies(removeSkippedBlocks(blankStrings(code, "all")));
    expect(bodies.some((body) => body.includes(".revokeSession("))).toBe(true);
    expect(bodies.some((body) => body.includes(".retireRefreshToken("))).toBe(false);
  });

  it("has no conditional or chained skip in the suites it counts", () => {
    const view = blankStrings(stripComments(postgresSuites.map((file) => readFileSync(file, "utf8")).join("\n")), "all");
    expect(conditionalSkipFindings(view)).toEqual([]);
  });

  it("no focused test can silently stop another case from running", () => {
    const focused = postgresSuites.flatMap((file) => {
      const text = stripComments(readFileSync(file, "utf8"));
      return [...text.matchAll(/\b(it|test|describe)\.only\s*\(|\b(fit|fdescribe)\s*\(/g)].map(
        (match) => `${file}:${text.slice(0, match.index ?? 0).split("\n").length}`,
      );
    });
    expect(focused).toEqual([]);
  });

  // Quoted or unquoted table, optional schema qualifier: `update "sessions" set`
  // writes exactly as `update sessions set` does.
  const WRITE = /insert\s+into|update\s+(?:"?\w+"?\s*\.\s*)?"?\w+"?\s+set|delete\s+from/i;

  // Module-level helpers that write, declared as `async function`, as a const
  // arrow, or as a const function expression. A method whose only write is a call
  // to one of these is a writing method; without this, an audit-only method would
  // need neither a Postgres case nor a debt entry.
  function helperBodies(source: string): Map<string, string> {
    const bodies = new Map<string, string>();
    const declarations = [
      /^(?:export\s+)?async function (\w+)\s*\(/gm,
      /^(?:export\s+)?function (\w+)\s*\(/gm,
      /^(?:export\s+)?const (\w+)\s*=\s*async\b/gm,
      /^(?:export\s+)?const (\w+)\s*=\s*\([^)]*\)\s*=>/gm,
    ];
    for (const declaration of declarations) {
      for (const match of source.matchAll(declaration)) {
        const ends = [source.indexOf("\n}", match.index), source.indexOf("\n};", match.index)]
          .filter((index) => index !== -1);
        const end = ends.length ? Math.min(...ends) : source.length;
        bodies.set(match[1], source.slice(match.index, end));
      }
    }
    return bodies;
  }

  // Helpers that write, to a fixed point: a helper that calls a writing helper
  // writes too, so a chain of any depth is classified. One level was a hole -
  // method -> reserveAndAudit -> writeAudit -> INSERT needed no Postgres case and
  // no debt entry.
  function writingHelpers(source: string = storeSource): string[] {
    const bodies = helperBodies(source);
    const helpers = new Set<string>();
    for (const [name, body] of bodies) if (WRITE.test(body)) helpers.add(name);
    for (let changed = true; changed; ) {
      changed = false;
      for (const [name, body] of bodies) {
        if (helpers.has(name)) continue;
        if ([...helpers].some((helper) => new RegExp(`\\b${helper}\\s*\\(`).test(body))) {
          helpers.add(name);
          changed = true;
        }
      }
    }
    return [...helpers];
  }

  function writingMethods(source: string = storeSource): string[] {
    const helpers = writingHelpers(source);
    const writers = new Set<string>();
    for (const body of source.split(/\n    async /).slice(1)) {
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
  //
  // `consumeProof` was on this list and came off it on the merge that brought dev
  // up to #430 (`fa2474c`), which added its real-Postgres cases in
  // `drizzle/race.test.ts`. The guard caught the debt being paid, which is the
  // same mechanism that catches new debt; the number here did not move to make a
  // run pass.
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

  it("classifies a writer reached through two helper levels", () => {
    // method -> reserveAndAudit -> writeAudit -> INSERT. At one helper level this
    // method was invisible and needed neither a Postgres case nor a debt entry.
    const source = [
      "async function writeAudit(client, row) {",
      "  await client.query(`insert into auth_audit_events (id, row_hash) values ($1, $2)`);",
      "}",
      "async function reserveAndAudit(client, row) {",
      "  await writeAudit(client, row);",
      "}",
      "class Store {",
      "    async reserveAndAuditOnly(client, row) {",
      "      await reserveAndAudit(client, row);",
      "    }",
      "    async readOnly(identityId) {",
      "      return client.query(\"select 1 from auth_identities where id = $1\", [identityId]);",
      "    }",
      "}",
    ].join("\n");
    const helpers = writingHelpers(source);
    expect(helpers).toContain("writeAudit");
    expect(helpers).toContain("reserveAndAudit");
    const writers = writingMethods(source);
    expect(writers).toContain("reserveAndAuditOnly");
    expect(writers).not.toContain("readOnly");
  });

  it("has no writing method outside the pinned gaps", () => {
    // Inside a test body, not merely somewhere in the file: a mention in an unused
    // helper or a title is not a case that ran.
    const bodies = testBodies(postgresText);
    const uncovered = writingMethods()
      .filter((name) => !bodies.some((body) => new RegExp(`\\.\\s*${name}\\s*\\(`).test(body)))
      .sort();
    expect(uncovered).toEqual([...KNOWN_WITHOUT_POSTGRES].sort());
  });
});
