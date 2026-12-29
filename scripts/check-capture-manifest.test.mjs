// Exit proof for check-capture-manifest.mjs (#353): a complete manifest
// passes, a manifest missing a required cell fails, and a manifest from a
// different head fails. Run with `node --test scripts/check-capture-manifest.test.mjs`.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const guard = join(here, "check-capture-manifest.mjs");
const fixture = (name) => join(here, "fixtures", "capture-manifest", name);
const HEAD = "a".repeat(40);
const run = (name, head = HEAD) =>
  spawnSync(process.execPath, [guard, fixture(name), head], { encoding: "utf8" });

test("complete manifest passes and prints one line", () => {
  const r = run("complete.json");
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /capture manifest OK: 2 cells/);
});

test("missing cell fails with the missing file named", () => {
  const r = run("missing.json");
  assert.equal(r.status, 1);
  assert.match(r.stdout, /missing otp-block--default--ar--dark\.png/);
});

test("entry from another head fails and names that head", () => {
  const r = run("wrong-head.json");
  assert.equal(r.status, 1);
  assert.match(r.stdout, /from bbbbbbbb/);
});

test("a manifest with no requiredFiles proves nothing and fails", () => {
  const r = run("no-required.json");
  assert.equal(r.status, 1);
  assert.match(r.stderr, /nothing is proven/);
});
