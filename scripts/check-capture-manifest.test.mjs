// Exit proof for check-capture-manifest.mjs (#353): a complete manifest
// passes, and every listed way of lying about coverage or about the heads an
// entry declares fails. This does not prove capture provenance: the module
// reads no files, so a manifest can self-report a matching head for a
// screenshot that was never taken there.
// The required list comes from the pinned matrix, never from the manifest.
// Run with `pnpm --filter @avuny/test-support build && node --test scripts/check-capture-manifest.test.mjs`
// (the build is a prerequisite: the CLI imports the package's dist).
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

test("complete manifest passes and prints exactly one line", () => {
  const r = run("complete.json");
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /capture manifest OK: 368 filenames listed/);
  assert.equal(r.stdout.trimEnd().split("\n").length, 1);
});

test("an invalid expected head still yields a one-line summary", () => {
  const r = spawnSync(process.execPath, [guard, fixture("complete.json"), "not\na-commit"], { encoding: "utf8" });
  assert.equal(r.status, 1);
  assert.equal(r.stdout.trimEnd().split("\n").length, 1);
});

test("missing cell fails with the missing filename named", () => {
  const r = run("missing.json");
  assert.equal(r.status, 1);
  assert.match(r.stdout, /missing alert--[a-z-]+--[a-z]{2}--[a-z]+/);
});

test("entry self-reporting another head fails", () => {
  const r = run("wrong-head.json");
  assert.equal(r.status, 1);
  assert.match(r.stdout, /self-reports bbbbbbbb/);
});

test("manifest head differing from the expected head fails", () => {
  const r = run("wrong-manifest-head.json");
  assert.equal(r.status, 1);
  assert.match(r.stdout, /manifest declares bbbbbbbb/);
});

test("a manifest that declares its own short list fails, because the matrix decides", () => {
  const r = run("self-declared-short.json");
  assert.equal(r.status, 1);
  assert.match(r.stderr, /the matrix decides, not the manifest/);
});

test("a matrix override is refused, so the pinned matrix stays the only authority", () => {
  const r = spawnSync(
    process.execPath,
    [guard, fixture("self-declared-short.json"), HEAD, fixture("self-declared-short.json")],
    { encoding: "utf8" },
  );
  assert.equal(r.status, 1);
  assert.match(r.stderr, /takes no matrix override/);
});

test("a manifest that is not an object with entries fails structurally", () => {
  const r = run("null.json");
  assert.equal(r.status, 1);
  assert.match(r.stderr, /not an object with an entries array/);
});

test("an implausible byte count fails", () => {
  const r = run("implausible-size.json");
  assert.equal(r.status, 1);
  assert.match(r.stdout, /declares 900000000 bytes/);
});
