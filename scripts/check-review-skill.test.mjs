// Mutation/inversion proof for check-review-skill.mjs: the guard
// passes on the real skill file and goes red on copies with one
// binding clause removed, naming the clause group that went
// missing. Each mutation asserts the replacement actually changed
// the text first, so a stale needle cannot fake a red result.
// Run with `node --test scripts/check-review-skill.test.mjs`.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const guard = join(here, "check-review-skill.mjs");
const skill = join(here, "..", ".agents", "skills", "review", "SKILL.md");
const real = readFileSync(skill, "utf8");
const run = (path) => spawnSync(process.execPath, [guard, path], { encoding: "utf8" });

const mutated = (needle) => {
  const text = real.replace(needle, "");
  assert.notEqual(text, real, `mutation needle not found in skill file: ${needle}`);
  const file = join(mkdtempSync(join(tmpdir(), "review-skill-")), "SKILL.md");
  writeFileSync(file, text);
  return file;
};

test("real skill file passes", () => {
  const r = run(skill);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /check-review-skill OK/);
});

test("removing the exact-head gate clause fails, naming the gate", () => {
  const r = run(mutated("No PR merges before a Codex/GPT review comment at the"));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /missing binding clause \[binding exact-head Codex\/GPT gate\]/);
});

test("removing both-reviewers disposition verification fails", () => {
  const r = run(mutated("Both fleet reviewers verify the disposition"));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /missing binding clause \[disposition verified by both fleet reviewers\]/);
});

test("removing the mutation pin fails", () => {
  const r = run(mutated("delete\n  or disable the wiring call: a test must go red"));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /missing binding clause \[mutation\/inversion result quoted in the record\]/);
});

test("removing rendered-state capture inspection fails", () => {
  const r = run(mutated("captures inspected, not just attached"));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /missing binding clause \[rendered states enumerated and inspected\]/);
});

test("removing row-by-row re-derivation fails", () => {
  const r = run(mutated("verified row by row with the rows shown"));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /missing binding clause \[tally\/count claims re-derived/);
});

test("missing skill file fails", () => {
  const r = run(join(tmpdir(), "review-skill-does-not-exist", "SKILL.md"));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /does not exist/);
});
