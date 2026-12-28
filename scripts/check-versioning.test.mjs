// Fixture proof for check-versioning.mjs (#283): a bump without a
// changelog fails, a bump whose changelog lacks proof links fails, a
// root bump fails, and a fully-linked bump passes. Run with
// `node --test scripts/check-versioning.test.mjs`.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const guard = join(here, "check-versioning.mjs");
const fixture = (name) => join(here, "fixtures", "versioning", name);
const run = (root) => spawnSync(process.execPath, [guard, root], { encoding: "utf8" });

test("valid bump with changelog + proof links passes", () => {
  const r = run(fixture("valid-bump"));
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /1 bumped/);
});

test("bump without changelog fails", () => {
  const r = run(fixture("bump-without-changelog"));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /no CHANGELOG\.md beside it/);
});

test("bump with changelog but no proof links fails", () => {
  const r = run(fixture("bump-without-proof-links"));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /missing proof PR link/);
  assert.match(r.stderr, /missing exact head SHA/);
  assert.match(r.stderr, /missing CI run link/);
  assert.match(r.stderr, /missing not-proven list/);
});

test("proof carried only by an older entry does not satisfy the bump", () => {
  const r = run(fixture("proof-in-old-entry"));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /missing proof PR link/);
  assert.match(r.stderr, /missing captures \(Captures: label\)/);
  assert.match(r.stderr, /missing not-proven list \(Not proven: label\)/);
});

test("root package bump fails", () => {
  const r = run(fixture("root-bump"));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /root package stays 0\.0\.0/);
});
