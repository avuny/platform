// Exit proof for check-capture-manifest.mjs (#353): a complete manifest
// passes, and every listed way of lying about coverage or about the heads an
// entry declares fails. This does not prove capture provenance: the module
// reads no files, so a manifest can self-report a matching head for a
// screenshot that was never taken there.
// The required list comes from the pinned matrix, never from the manifest.
// Run with `pnpm --filter @avuny/test-support build && pnpm --filter @avuny/mobile-ui build`
// then `node --test scripts/check-capture-manifest.test.mjs` (both builds are
// prerequisites: the CLI imports the test-support dist, and the pinned-matrix
// generator reads the mobile-ui build).
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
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

// The pinned matrix path is fixed, so a malformed matrix is exercised by
// copying the CLI next to a throwaway fixtures tree. This adds no override
// channel to the shipped script: the copy is the test's, and the real path is
// still the only one the real CLI reads.
const withPinnedMatrix = (matrixSource, runWith) => {
  const root = mkdtempSync(join(tmpdir(), "capture-matrix-"));
  try {
    mkdirSync(join(root, "fixtures", "capture-manifest"), { recursive: true });
    copyFileSync(guard, join(root, "check-capture-manifest.mjs"));
    writeFileSync(join(root, "fixtures", "capture-manifest", "matrix.json"), matrixSource);
    return runWith(join(root, "check-capture-manifest.mjs"));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
};

test("a pinned matrix that is null fails structurally, not with a stack trace", () => {
  const r = withPinnedMatrix("null", (script) =>
    spawnSync(process.execPath, [script, fixture("complete.json"), HEAD], { encoding: "utf8" }),
  );
  assert.equal(r.status, 1);
  assert.match(r.stderr, /the pinned matrix is not a JSON object/);
  assert.doesNotMatch(r.stderr, /TypeError/);
});

test("a pinned matrix without a requiredFiles array fails structurally", () => {
  const r = withPinnedMatrix('{"requiredFiles":"nope"}', (script) =>
    spawnSync(process.execPath, [script, fixture("complete.json"), HEAD], { encoding: "utf8" }),
  );
  assert.equal(r.status, 1);
  assert.match(r.stderr, /has no requiredFiles array/);
});

test("a pinned matrix that repeats a cell name fails instead of overstating coverage", () => {
  const matrix = JSON.parse(readFileSync(fixture("matrix.json"), "utf8"));
  const repeated = { requiredFiles: [matrix.requiredFiles[0], matrix.requiredFiles[0]] };
  const r = withPinnedMatrix(JSON.stringify(repeated), (script) =>
    spawnSync(process.execPath, [script, fixture("complete.json"), HEAD], { encoding: "utf8" }),
  );
  assert.equal(r.status, 1);
  assert.match(r.stderr, /repeats 1 cell name\(s\)/);
});

// #366: the pinned cell list is generated from the board matrix, and --check
// is the condition that catches drift. These three cases prove the condition
// passes on the checked-in file, fails on a drifted one, and fails closed when
// the matrix cannot be read at all.
const generator = join(here, "generate-capture-manifest-matrix.mjs");
const runGenerator = (args, script = generator) =>
  spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });

test("the pinned cell list is up to date with the board matrix", () => {
  const r = runGenerator(["--check"]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /capture matrix fixture OK: 368 cells/);
});

test("a drifted pinned cell list fails --check and names the generator", () => {
  const drifted = join(mkdtempSync(join(tmpdir(), "capture-drift-")), "matrix.json");
  const pinned = JSON.parse(readFileSync(fixture("matrix.json"), "utf8"));
  // Canonical formatting plus one removed cell: the mismatch has to come from
  // the cell list, not from whitespace, or the test would pass on formatting
  // alone and prove nothing about drift detection.
  writeFileSync(
    drifted,
    `${JSON.stringify({ ...pinned, requiredFiles: pinned.requiredFiles.slice(0, -1) }, null, 2)}\n`,
  );
  const r = runGenerator(["--check", `--file=${drifted}`]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /out of date/);
  // The suggested command has to name the file that is actually out of date,
  // or following it rewrites the default fixture instead.
  assert.ok(
    r.stderr.includes(`--file=${JSON.stringify(drifted)}`),
    `the rerun hint should name the custom target, got: ${r.stderr}`,
  );
});

test("the generator fails closed when the board matrix build is missing", () => {
  const lonely = join(mkdtempSync(join(tmpdir(), "capture-nobuild-")), "generate.mjs");
  copyFileSync(generator, lonely);
  // The loader travels with the script: `register()` resolves it relative to
  // the script's own URL, so a copy without it fails for the wrong reason.
  copyFileSync(join(here, "capture-matrix-loader.mjs"), join(dirname(lonely), "capture-matrix-loader.mjs"));
  const r = runGenerator(["--check"], lonely);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /pnpm --filter @avuny\/mobile-ui build/);
});

test("an implausible byte count fails", () => {
  const r = run("implausible-size.json");
  assert.equal(r.status, 1);
  assert.match(r.stdout, /declares 900000000 bytes/);
});
