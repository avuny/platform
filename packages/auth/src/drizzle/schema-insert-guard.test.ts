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

  it("has no focused case that would stop its siblings from running", () => {
    for (const name of suites) {
      const text = source(name);
      expect(
        /\b(?:it|test|describe)(?:\.concurrent)?\.only\s*\(/.test(text),
        `${name} must not use .only - a focused case makes the rest of the file report a pass it did not earn`,
      ).toBe(false);
    }
  });

  it("has no skipped or todo case standing in for a proof", () => {
    for (const name of suites) {
      const text = source(name);
      // The whole-file `describe.skip` when there is no DATABASE_URL is the one
      // allowed skip and is deliberately not matched here: it is the documented
      // "no database on this machine" path, and it skips nothing that would
      // otherwise have run.
      expect(
        /\b(?:it|test)\.(?:skip|skipIf|todo|fails|concurrent\.skip)\s*\(/.test(text),
        `${name} must not skip a case - a skip reads as a pass in every summary`,
      ).toBe(false);
    }
  });
});
