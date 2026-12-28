// Source guard (#304, external pass 8150116713 P2-1, gate 8150021979 P2,
// external pass 8150584881 P2): the behavioural test covers two of the ten
// audit call sites, so it would stay green if an eleventh route arrived
// reading the raw header, or if one of the other eight had been missed. That
// is exactly how #304 happened: requestLogger validated the id, the header
// was replaced, and every call site kept reading the header. This guard is
// what makes the fix permanent.
//
// Two properties make it a guard rather than decoration. The needle is
// assembled from parts, so this file cannot match itself - a guard that has
// to exempt its own path has a hole in it. And the match is case-insensitive:
// HTTP header names are case-insensitive, `X-Request-ID` is how most clients
// and proxies spell it, and a guard that only knew the lower-case spelling
// would guard the spelling that happened to be typed first.
//
// Tests are out of scope on purpose - a test must send the client header to
// prove what the route does with it; the guard is about shipped source.
//
// Known limits, in the order they were found:
// - a name that is only computable at runtime, or computed by an expression
//   rather than a literal (`["x","request","id"].join("-")`), is not resolved:
//   the scan resolves literals, file-local constants and imported constants,
//   not expressions;
// - a header name assembled from request data.
// Every fixture in this file has to be proven non-vacuous the same way: delete
// the code path it covers, run the file, and watch it red - locally, before the
// head is pushed. A fixture that asserts only "a hit exists" passes while the
// call it names is missed, which has happened three times here; the proof is the
// mutation, not the assertion.
//
// **The guard catches the accidental shape; review catches the deliberate
// one.** An author who computes a header name to get past a source scan has
// also written code no reviewer would accept, and adding expression
// evaluation here would still leave the next construction to find.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const RAW_HEADER = ["x", "request", "id"].join("-");

/**
 * The value handed to each `requestId` sink: `requestId: <expr>` in an object,
 * `o.requestId = <expr>`, and the shorthand `requestId` (which is only the
 * validated value when the name is bound to it).
 */
export function requestIdValues(source: string): Array<{ value: string }> {
  // Comments and type positions are not sinks. A comment that mentions
  // `requestId:` or an `interface` member `requestId: string` would otherwise
  // fail the validated-id check and red CI on honest code - a guard that fails
  // innocent code is broken, whatever it catches.
  const code = stripCommentsAndTypes(source)
  const out: Array<{ value: string }> = []
  for (const match of code.matchAll(/\brequestId\s*:\s*([^,}\n]+)/g)) {
    const value = match[1].trim()
    if (!TYPE_VALUE.test(value)) out.push({ value })
  }
  for (const match of code.matchAll(/\.requestId\s*=\s*([^;\n]+)/g)) {
    const value = match[1].trim()
    if (!TYPE_VALUE.test(value)) out.push({ value })
  }
  return out
}

/** A value that is a type, not an expression. */
const TYPE_VALUE =
  /^(?:string|number|boolean|bigint|symbol|unknown|any|null|undefined|never|void|object|Date)\b|^(?:Record|Array|Readonly|Partial|Pick|Omit|Promise)\s*<|^\w+\[\]$/

/**
 * Blank what is not code: comments, string and template contents, and the
 * bodies of `interface`/`type` declarations.
 *
 * Blanking rather than marking is the point. A marker appended after the
 * opening brace leaves the body in the source for the scanner to read, and a
 * string left intact keeps its contents - so `requestId: RequestId`,
 * `requestId: AuditRequestId | null` and `log.warn("requestId: " + id)` all
 * became sinks and red CI on honest code.
 */
export function stripCommentsAndTypes(source: string): string {
  let out = ""
  let quote: string | null = null
  // Depth of `${ ... }` inside a template literal: code there is code, not
  // text, so it is copied through rather than blanked.
  let interpolation = 0
  let i = 0
  while (i < source.length) {
    const ch = source[i]
    const next = source[i + 1]
    if (interpolation > 0) {
      if (ch === "{") interpolation += 1
      else if (ch === "}") {
        interpolation -= 1
        // Closing the interpolation returns us to the template's literal text.
        // Without this the template's closing backtick opened a *new* template
        // and everything after it was blanked - the scanner losing state, and
        // silently passing code it never read.
        if (interpolation === 0) quote = "`"
      }
      out += ch
      i += 1
      continue
    }
    if (quote === "`" && ch === "$" && next === "{") {
      interpolation = 1
      quote = null
      out += ch + next
      i += 2
      continue
    }
    if (quote) {
      if (ch === "\\") {
        out += "  "
        i += 2
        continue
      }
      if (ch === quote) {
        quote = null
        out += ch
        i += 1
        continue
      }
      // Keep line structure so offsets and lines stay put; drop the contents.
      out += ch === "\n" ? "\n" : " "
      i += 1
      continue
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch
      out += ch
      i += 1
      continue
    }
    if (ch === "/" && next === "/") {
      while (i < source.length && source[i] !== "\n") i += 1
      continue
    }
    if (ch === "/" && next === "*") {
      i += 2
      while (i < source.length && !(source[i] === "*" && source[i + 1] === "/")) i += 1
      i += 2
      continue
    }
    out += ch
    i += 1
  }
  return blankTypeBodies(out)
}

/** Replace the body of every `interface X { ... }` / `type X = { ... }` with spaces. */
function blankTypeBodies(source: string): string {
  const chars = [...source]
  // `interface X {` may carry generics and `extends`, but never a `)`, a `;`
  // or another brace before its body; `type X = {` is an alias to an object
  // type. Both were loose enough to swallow the *next* block: a semicolon-free
  // `type Label = string` followed by a function blanked the function body.
  const declaration =
    /\binterface\s+[\w$]+[^;{}()]*\{|\btype\s+[\w$]+\s*(?:<[^<>]*>)?\s*=\s*\{/g
  for (const match of source.matchAll(declaration)) {
    const open = (match.index ?? 0) + match[0].length - 1
    let depth = 0
    for (let i = open; i < chars.length; i += 1) {
      if (chars[i] === "{") depth += 1
      else if (chars[i] === "}") {
        depth -= 1
        if (depth === 0) {
          for (let j = open + 1; j < i; j += 1) {
            if (chars[j] !== "\n") chars[j] = " "
          }
          break
        }
      }
    }
  }
  return chars.join("")
}

/** A value that is the validated context id, optionally null-coalesced. */
const VALIDATED_ID = /^(?:c\.var\.requestId|requestId)\s*(?:\?\?\s*null)?$/

const packageRoot = join(__dirname, "..", "..");
const sourceRoot = join(packageRoot, "src");

export interface RawHeaderHit {
  readonly line: number;
  readonly text: string;
}

/** Lines of `source` that read the raw request-id header, in any spelling. */
export function rawHeaderReadsIn(source: string): RawHeaderHit[] {
  const hits: RawHeaderHit[] = [];
  source.split("\n").forEach((text, index) => {
    if (text.toLowerCase().includes(RAW_HEADER)) hits.push({ line: index + 1, text: text.trim() });
  });
  return hits;
}

/**
 * Identifiers that hold the raw header name, so `c.req.header(REQUEST_ID_HEADER)`
 * is the same read as the literal. A constant for a header name is ordinary
 * code, and the literal scan alone would miss it.
 *
 * `lookup(specifier)` reads a local module, so an imported constant is resolved
 * one level; without it only file-local bindings are found.
 */
export function headerNameIdentifiers(
  source: string,
  lookup?: (specifier: string) => string | null,
): Set<string> {
  const names = new Set<string>();
  const pattern = new RegExp(
    `\\b(?:const|let|var)\\s+([A-Za-z_$][\\w$]*)\\s*(?::\\s*[\\w<>\\[\\]|\\s]+)?=\\s*["'\`][^"'\`]*${RAW_HEADER}[^"'\`]*["'\`]`,
    "gi",
  )
  for (const match of source.matchAll(pattern)) names.add(match[1])
  for (const match of source.matchAll(/import\s*\{([^}]*)\}\s*from\s*["'](\.[^"']+)["']/g)) {
    const module = lookup?.(match[2])
    if (!module) continue
    if (!module.toLowerCase().includes(RAW_HEADER)) continue
    for (const part of match[1].split(",")) {
      const name = part.trim().split(/\s+as\s+/).pop()?.trim()
      if (name) names.add(name)
    }
  }
  return names
}

/**
 * A header read whose name is an identifier, in any of the forms ordinary code
 * produces: `c.req.header(name)`, `c.req.header?.(name)`,
 * `c.req.headers.get(name)`, `c.req.headers["get"](name)`, a line break
 * between `.headers` and `.get`, and a local alias of `c.req.headers`
 * (`const headers = c.req.headers; headers.get(name)`).
 *
 * The scan runs over the whole source rather than line by line, because a
 * line-oriented matcher misses a call whose receiver and accessor sit on
 * different lines - which is what a formatter produces, not what an evader
 * writes.
 */
function headerCallsWithIdentifier(source: string): Array<{ line: number; text: string; name: string }> {
  const out: Array<{ line: number; text: string; name: string }> = []
  const lineOf = (index: number) => source.slice(0, index).split("\n").length
  const aliases = new Set<string>()
  for (const match of source.matchAll(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*[A-Za-z_$][\w$]*\.req\.headers\b/g)) {
    aliases.add(match[1])
  }
  // Optional chaining on the receiver is ordinary code: `c.req?.header(name)`
  // and `c.req.headers?.get(name)` both appear in real files, and both are the
  // same read. An alias of `c.req` (`const req = c.req`) and a destructured
  // `const { headers } = c.req` are collected too.
  for (const match of source.matchAll(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*[A-Za-z_$][\w$]*\.req\b(?!\s*\.)/g)) {
    aliases.add(match[1])
  }
  for (const match of source.matchAll(/\b(?:const|let|var)\s*\{\s*([A-Za-z_$][\w$]*)[^}]*\}\s*=\s*[A-Za-z_$][\w$]*\.req\b/g)) {
    aliases.add(match[1])
  }
  const receivers = [
    "[A-Za-z_$][\\w$]*\\s*\\??\\.\\s*req\\s*\\??\\.\\s*headers",
    "[A-Za-z_$][\\w$]*\\s*\\??\\.\\s*req",
  ]
  for (const alias of aliases) receivers.push(`${alias.replace(/[$]/g, "\\$&")}\\s*\\??\\.\\s*headers`, alias.replace(/[$]/g, "\\$&"))
  const accessors = ["header", "get", "\\[\\s*[\"']get[\"']\\s*\\]"]
  const pattern = new RegExp(
    `(?:${receivers.join("|")})\\s*\\??\\.?\\s*(?:${accessors.join("|")})\\s*\\??\\.?\\s*\\(\\s*([A-Za-z_$][\\w$]*)\\s*[,)]`,
    "g",
  )
  for (const match of source.matchAll(pattern)) {
    out.push({ line: lineOf(match.index ?? 0), text: match[0].trim(), name: match[1] })
  }
  return out
}

/**
 * The scan itself, as a function so a test can hand it a file that violates and
 * watch it report one. Deleting the loop that calls this would leave the tree
 * assertion green; calling it with a known-bad input cannot.
 */
export function scanForRawHeaderReads(
  files: string[],
  read: (file: string) => string,
  lookup?: (from: string, specifier: string) => string | null,
): { hits: string[]; scanned: string[] } {
  const hits: string[] = []
  const scanned: string[] = []
  for (const file of files) {
    const source = read(file)
    scanned.push(file)
    for (const hit of rawHeaderReadsIn(source)) hits.push(`${file}:${hit.line}: ${hit.text}`)
    const names = headerNameIdentifiers(source, (specifier) => lookup?.(file, specifier) ?? null)
    for (const call of headerCallsWithIdentifier(source)) {
      if (names.has(call.name)) hits.push(`${file}:${call.line}: ${call.text}`)
    }
  }
  return { hits, scanned }
}

/** Read a local module a source file imports, so a constant can be resolved. */
function readLocal(from: string, specifier: string): string | null {
  if (!specifier.startsWith(".")) return null;
  const dir = from.slice(0, from.lastIndexOf("/"));
  for (const candidate of [specifier.replace(/\.js$/, ".ts"), `${specifier}.ts`, `${specifier}/index.ts`]) {
    try {
      return readFileSync(join(dir, candidate), "utf8");
    } catch {
      continue;
    }
  }
  return null;
}

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...sourceFiles(path));
    else if (entry.name.endsWith(".ts")) out.push(path);
  }
  return out.sort();
}

const allFiles = sourceFiles(sourceRoot);
const shipped = allFiles.filter((f) => !/\.(test|spec)\.ts$/.test(f));
const routeFiles = shipped.filter((f) => f.endsWith(".route.ts"));

describe("no auth route reads the raw request-id header (#304)", () => {
  it("catches every spelling of the header, not just the lower-case one", () => {
    // The end-to-end scan below only ever sees what is in the tree today. This
    // case pins the matcher itself: `X-Request-ID` is the spelling a client or
    // proxy actually sends, and it must fail the same as the lower-case form.
    for (const spelling of ["x-request-id", "X-Request-ID", "X-REQUEST-ID", "x-Request-Id"]) {
      const hits = rawHeaderReadsIn(`    requestId: c.req.header("${spelling}") ?? null,`);
      expect(hits, spelling).toHaveLength(1);
      expect(hits[0]?.line, spelling).toBe(1);
    }
    expect(rawHeaderReadsIn("    requestId: c.var.requestId ?? null,")).toEqual([]);
  });

  it("scans the shipped source, not an empty list", () => {
    // A walk that silently found nothing would make the checks below pass
    // for the wrong reason - the same defect as a guard that cannot fire.
    expect(shipped.length).toBeGreaterThan(20);
    expect(routeFiles.length).toBeGreaterThanOrEqual(9);
    const names = shipped.map((f) => relative(sourceRoot, f));
    for (const route of [
      "sign-in", "sign-up", "verify-otp", "refresh", "send-otp",
      "sign-out", "sign-out-all", "change-password", "revoke-session",
    ]) {
      expect(names, route).toContain(join("hono-routes", `${route}.route.ts`));
    }
  });

  it("finds no raw header read in shipped source, and scans every file", () => {
    const { hits, scanned } = scanForRawHeaderReads(
      shipped,
      (file) => readFileSync(file, "utf8"),
      (from, specifier) => readLocal(from, specifier),
    );
    // The scan has to have looked at the tree it claims to have looked at:
    // an emptied loop would report zero hits for the wrong reason.
    expect(scanned).toEqual(shipped);
    // The audit id is c.var.requestId, published by requestLogger after it
    // validates the client value. No shipped file needs the header name.
    expect(hits, `raw request-id header read:\n${hits.join("\n")}`).toEqual([]);
  });

  it("fails a header name held in a local constant", () => {
    const source = [
      `const REQUEST_ID_HEADER = "${RAW_HEADER}";`,
      "const id = c.req.header(REQUEST_ID_HEADER) ?? null;",
    ].join("\n");
    const { hits } = scanForRawHeaderReads(["fake.ts"], () => source);
    // Two: the constant's own line, and the call that uses the name.
    expect(hits).toHaveLength(2);
    expect(hits.some((hit) => hit.includes("c.req.header(REQUEST_ID_HEADER)"))).toBe(true);
  });

  it("fails a header name imported from another module", () => {
    const route = [
      'import { REQUEST_ID_HEADER } from "./headers.js";',
      "const id = c.req.header(REQUEST_ID_HEADER) ?? null;",
    ].join("\n");
    const headers = `export const REQUEST_ID_HEADER = "${RAW_HEADER}";`;
    const { hits } = scanForRawHeaderReads(
      ["fake.ts"],
      () => route,
      (from, specifier) => (specifier === "./headers.js" ? headers : null),
    );
    expect(hits).toHaveLength(1);
  });

  it("catches the same read through .headers.get", () => {
    const source = [
      `const REQUEST_ID_HEADER = "${RAW_HEADER}";`,
      "const id = c.req.headers.get(REQUEST_ID_HEADER) ?? null;",
    ].join("\n");
    const { hits } = scanForRawHeaderReads(["fake.ts"], () => source);
    expect(hits.some((hit) => hit.includes("c.req.headers.get(REQUEST_ID_HEADER)"))).toBe(true);
  });

  it("catches the ordinary spellings of the same read", () => {
    // Each of these is what an author or a formatter writes, not an evasion.
    const spellings = [
      `const id = c.req.headers.get(REQUEST_ID_HEADER) ?? null;`,
      `const id = c.req.header?.(REQUEST_ID_HEADER) ?? null;`,
      `const id = c.req.headers["get"](REQUEST_ID_HEADER) ?? null;`,
      "const id = c.req.headers\n  .get(REQUEST_ID_HEADER) ?? null;",
      "const headers = c.req.headers;\nconst id = headers.get(REQUEST_ID_HEADER) ?? null;",
    ];
    for (const body of spellings) {
      const source = [`const REQUEST_ID_HEADER = "${RAW_HEADER}";`, body].join("\n");
      const { hits } = scanForRawHeaderReads(["fake.ts"], () => source);
      expect(hits.length, body).toBeGreaterThan(1);
      expect(hits.some((hit) => /(?:header|get)\W{0,4}\(\s*REQUEST_ID_HEADER/.test(hit)), body).toBe(true);
    }
  });

  it("catches optional-chaining receivers and req aliases", () => {
    const spellings = [
      `const id = c.req?.header(REQUEST_ID_HEADER) ?? null;`,
      `const id = c.req.headers?.get(REQUEST_ID_HEADER) ?? null;`,
      "const req = c.req;\nconst id = req.headers.get(REQUEST_ID_HEADER) ?? null;",
      "const { headers } = c.req;\nconst id = headers.get(REQUEST_ID_HEADER) ?? null;",
    ];
    for (const body of spellings) {
      const source = [`const REQUEST_ID_HEADER = "${RAW_HEADER}";`, body].join("\n");
      const { hits } = scanForRawHeaderReads(["fake.ts"], () => source);
      // Not merely "a hit exists": the constant's own line is a hit, so an
      // assertion that only looks for the name passes while the call is
      // missed. The matched text has to contain the call itself.
      expect(
        hits.some((hit) => /(?:header|get)\(\s*REQUEST_ID_HEADER/.test(hit)),
        body,
      ).toBe(true);
    }
  });

  it("does not resolve a computed name, and that is the named limit", () => {
    // Pinned as a limit rather than left to be discovered: an expression that
    // builds the header name is a deliberate shape, not one an author writes
    // by accident, so it is review's business and the README says so.
    const source = [
      `const REQUEST_ID_HEADER = ["x", "request", "id"].join("-");`,
      "const id = c.req.header(REQUEST_ID_HEADER) ?? null;",
    ].join("\n");
    const { hits } = scanForRawHeaderReads(["fake.ts"], () => source);
    expect(hits).toHaveLength(0);
  });

  it("reports a violating file handed to it, so the wiring cannot be a no-op", () => {
    // The mutation pin: delete the loop that calls the scan and the tree
    // assertion still passes on an empty list. This one cannot pass that way.
    const { hits } = scanForRawHeaderReads(["bad.route.ts"], () => `const id = c.req.header("${RAW_HEADER}")`);
    expect(hits).toHaveLength(1);
  });

  it("every requestId value in a route is the validated context value", () => {
    // Structural, not a substring: the old check passed any file containing the
    // text `c.var.requestId` anywhere, so a decoy comment next to a real
    // raw-header read satisfied it. This reads the value at each requestId sink.
    const wrong: string[] = [];
    for (const file of routeFiles) {
      for (const sink of requestIdValues(readFileSync(file, "utf8"))) {
        if (!VALIDATED_ID.test(sink.value)) {
          wrong.push(`${relative(packageRoot, file)}: requestId = ${sink.value}`);
        }
      }
    }
    expect(wrong, `route carries a request id from elsewhere:\n${wrong.join("\n")}`).toEqual([]);
  });

  it("does not treat a comment or a type member as a sink", () => {
    // Both used to red CI on honest code: the comment mentions the sink shape,
    // and an interface declares the field's type.
    const source = [
      "// audit({ requestId: rawHeader }) is what this replaced",
      "interface AuditRow {",
      "  requestId: AuditRequestId | null",
      "  action: string",
      "}",
      'log.warn("requestId: " + id)',
      "audit({ requestId: c.var.requestId ?? null })",
    ].join("\n");
    const values = requestIdValues(source);
    expect(values.map((sink) => sink.value)).toEqual(["c.var.requestId ?? null"]);
  });

  it("finds a sink inside a template interpolation", () => {
    // The interpolation is executable code: blanking the whole template erased
    // it, so an unvalidated sink inside `${...}` was invisible.
    const source = [
      "const id = c.req.header(NAME)",
      "log.info(`audit ${audit({ requestId: id })}`)",
    ].join("\n");
    const values = requestIdValues(source);
    expect(values.map((sink) => sink.value)).toEqual(["id"]);
  });

  it("finds a sink after a closed interpolation", () => {
    // The closing backtick of the first template used to open a second one, so
    // everything after it - including this audit call - was blanked.
    const source = [
      "log.info(`one ${count}`)",
      "audit({ requestId: c.req.header(NAME) })",
    ].join("\n");
    const values = requestIdValues(source);
    expect(values.map((sink) => sink.value)).toEqual(["c.req.header(NAME)"]);
  });

  it("does not read a generic type alias body as sinks", () => {
    const source = [
      "type Row<T> = {",
      "  requestId: RequestId",
      "  value: T",
      "}",
      "audit({ requestId: c.var.requestId ?? null })",
    ].join("\n");
    const values = requestIdValues(source);
    expect(values.map((sink) => sink.value)).toEqual(["c.var.requestId ?? null"]);
  });

  it("does not let a semicolon-free type alias swallow the next block", () => {
    // `type Label = string` with no semicolon used to make the function's brace
    // look like the type body's brace, blanking the function and its sink.
    const source = [
      "type Label = string",
      "function record(raw: string) {",
      "  audit({ requestId: raw })",
      "}",
    ].join("\n");
    const values = requestIdValues(source);
    expect(values.map((sink) => sink.value)).toEqual(["raw"]);
  });

  it("keeps a real sink that follows a nested object type", () => {
    const source = [
      "type Row = {",
      "  meta: { requestId: AuditRequestId | null }",
      "}",
      "audit({ requestId: c.var.requestId ?? null })",
    ].join("\n");
    const values = requestIdValues(source);
    expect(values.map((sink) => sink.value)).toEqual(["c.var.requestId ?? null"]);
  });

  it("rejects a decoy comment beside a raw-header read in the requestId value", () => {
    // The shape the old substring check accepted: a comment that says the
    // blessed thing, and an assignment that does not do it.
    const source = [
      "// requestId comes from c.var.requestId, never the raw header",
      'const id = c.req.header("x-request-id") ?? null;',
      "audit({ requestId: id })",
    ].join("\n");
    const values = requestIdValues(source);
    expect(values.length).toBeGreaterThan(0);
    expect(values.every((sink) => VALIDATED_ID.test(sink.value))).toBe(false);
  });
});
