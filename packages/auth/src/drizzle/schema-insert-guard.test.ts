import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// What is left of the insert guard after #417, and why it is still here.
//
// The guard used to prove two things. First, that every insert site supplies every
// NOT NULL column with no default, by parsing the migrations into a schema and
// matching the inserts against it - five review passes each found one more SQL
// spelling it did not parse. Second, that every store method that writes has a
// real-Postgres case, by matching method names against the text of the test files.
//
// Both are replaced in this PR, and by stronger things: the database answers the
// first (`required-columns.pg.test.ts` reads `information_schema`, which is the
// migrated schema rather than a guess about it), and execution answers the second
// (`store-coverage.pg.test.ts` runs all 36 methods against the migrated schema and
// fails on a database error or on a case that issues no statement).
//
// What no replacement covers is the way those two proofs can be silenced without
// anyone noticing: a focused test that stops its siblings from running, a skip that
// turns a case into a pass, or a suite that stops being read at all. That is what
// this file checks now, which is why it still exists rather than being deleted with
// the parser it used to carry.
//
// The filename stays. `tests/ci-wiring.test.mjs` asserts that the vitest config
// selects this path, so renaming it is a change to that assertion - its own slice,
// not a silent edit inside this one.

const here = dirname(fileURLToPath(import.meta.url));

// The two files that carry the #417 proofs. Both skip cleanly when DATABASE_URL is
// absent, which is why the verify job is green without a database and why the
// Postgres job is where they actually prove anything.
const suites = ["required-columns.pg.test.ts", "store-coverage.pg.test.ts"];

const source = (name: string) => readFileSync(join(here, name), "utf8");

// Comments are removed before any pattern runs: a commented-out `describe.skip`
// is not a skip, and prose mentioning `.only` is not a focus. The `[^:]` guard
// keeps `https://` from being read as a comment.
const withoutComments = (text: string): string =>
  text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/[^\n]*/g, "$1");

describe("the Postgres proofs cannot be silently narrowed", () => {
  it("reads both suites and finds real cases in each", () => {
    for (const name of suites) {
      const text = source(name);
      expect(text.length, `${name} must not be empty`).toBeGreaterThan(500);
      // A file whose cases were all removed still imports cleanly and reports a
      // pass, so the count is asserted rather than assumed.
      expect((text.match(/\bit\(/g) ?? []).length, `${name} must declare cases`).toBeGreaterThan(0);
    }
  });

  // One rule for both narrowing routes, because they are the same route: a
  // modifier on `it`/`test`/`describe` that changes which cases run. The previous
  // version matched `.only(` and a fixed list of skip forms, which a suite-level
  // `describe.skip`, an unconditional `describe.skip` alias, or `it.each(...).only`
  // all walked past (advisory 8311709467, F3). Here every modifier is collected and
  // the set is asserted, so a form nobody thought of fails too.
  it("uses only the case forms it declares, and the one conditional skip", () => {
    for (const name of suites) {
      const text = withoutComments(source(name));
      // A file name matches the same shape - `store.test.ts` reads as `test.ts` -
      // so an extension is not a modifier.
      const EXTENSIONS = new Set(["ts", "tsx", "js", "jsx", "mjs", "cjs", "json"]);
      const modifiers = [...text.matchAll(/\b(it|test|describe)\s*\.\s*([A-Za-z]+)/g)]
        .filter((match) => !EXTENSIONS.has(match[2] as string))
        .map((match) => `${match[1]}.${match[2]}`);

      // The only modifier allowed is the bare `describe.skip` the DATABASE_URL
      // conditional needs. Anything else - `.only`, `.each`, `.concurrent`,
      // `.skipIf`, `.todo`, `.fails` - narrows or silences cases.
      expect(
        modifiers.filter((modifier) => modifier !== "describe.skip"),
        `${name} must not modify a case: a focused, parameterised or skipped form changes which cases run`,
      ).toEqual([]);

      // Exactly one occurrence, so a second `describe.skip` (the call form, which
      // would disable a suite outright) cannot hide beside the conditional one.
      expect(
        modifiers.filter((modifier) => modifier === "describe.skip").length,
        `${name} must carry exactly one describe.skip - the conditional one`,
      ).toBe(1);

      // And it has to be the conditional: `url ? describe : describe.skip`. An
      // unconditional alias has the same single occurrence and is caught here.
      expect(
        /\?\s*describe\s*:\s*describe\.skip\b/.test(text),
        `${name} may only skip through the DATABASE_URL conditional, not unconditionally`,
      ).toBe(true);
    }
  });
});
