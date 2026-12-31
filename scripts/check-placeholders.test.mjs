// Behaviour tests for scripts/check-placeholders.mjs (#84 item 6).
// The guard reads process.cwd(), so each case builds a temp tree:
// the 14 allowlisted scaffolds (labelled placeholders, or the stale
// check fires) plus the package under test.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const guard = join(dirname(fileURLToPath(import.meta.url)), "check-placeholders.mjs");
const ALLOWLISTED = [
  "@avuny/lint-config", "@avuny/sync", "@avuny/sync-contracts",
  "@avuny/sync-client", "@avuny/sync-server", "@avuny/tsconfig",
  "@avuny/erp-admin", "@avuny/workout-admin", "@avuny/workout-api",
  "@avuny/workout-mobile", "@avuny/workout-contracts", "@avuny/workout-db",
  "@avuny/workout-domain", "@avuny/workout-web",
];

function writePkg(root, dir, name, scripts) {
  mkdirSync(join(root, dir), { recursive: true });
  writeFileSync(
    join(root, dir, "package.json"),
    JSON.stringify({ name, scripts }, null, 2) + "\n",
  );
}

function run(subject) {
  const root = mkdtempSync(join(tmpdir(), "check-placeholders-"));
  for (const name of ALLOWLISTED) {
    writePkg(root, `scaffolds/${name.split("/")[1]}`, name, {
      test: `node -e "console.log('test placeholder: ${name}')"`,
    });
  }
  subject(root);
  try {
    const stdout = execFileSync("node", [guard], { cwd: root, encoding: "utf8" });
    return { status: 0, stdout, stderr: "" };
  } catch (error) {
    return { status: error.status, stdout: error.stdout ?? "", stderr: error.stderr ?? "" };
  }
}

test("real test script passes and allowlisted debt is printed by name", () => {
  const result = run((root) =>
    writePkg(root, "packages/real", "@avuny/real", { test: "vitest run" }),
  );
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /allowlisted-placeholder: @avuny\/sync —/);
  assert.match(result.stdout, /14 allowlisted scaffold packages/);
});

test("unlisted labelled placeholder fails", () => {
  const result = run((root) =>
    writePkg(root, "packages/new", "@avuny/new", {
      test: "node -e \"console.log('test placeholder: @avuny/new')\"",
    }),
  );
  assert.equal(result.status, 1);
  assert.match(result.stderr, /placeholder test script not allowlisted/);
});

test("unlabelled no-op fails, including node -e console.log and chains", () => {
  for (const script of ["echo ok", "node -e \"console.log('done')\"", "echo a && true"]) {
    const result = run((root) =>
      writePkg(root, "packages/new", "@avuny/new", { test: script }),
    );
    assert.equal(result.status, 1, script);
    assert.match(result.stderr, /unlabelled no-op test script/);
  }
});

test("unlabelled no-op fails even for an allowlisted package", () => {
  const result = run((root) =>
    writePkg(root, "scaffolds/sync", "@avuny/sync", { test: "echo ok" }),
  );
  assert.equal(result.status, 1);
  assert.match(result.stderr, /unlabelled no-op test script/);
});

test("missing test script fails outside fixtures, passes inside", () => {
  const missing = run((root) =>
    writePkg(root, "packages/new", "@avuny/new", { build: "tsc" }),
  );
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /no test script/);

  const fixture = run((root) =>
    writePkg(root, "scripts/fixtures/demo", "@fixture/demo", {}),
  );
  assert.equal(fixture.status, 0, fixture.stderr);
});

test("real runner with a placeholder echo is real, not a placeholder", () => {
  const result = run((root) =>
    writePkg(root, "packages/real", "@avuny/real", {
      test: "vitest run && echo placeholder",
    }),
  );
  assert.equal(result.status, 0, result.stderr);
});

test("blank or whitespace-only script fails as a no-op, not a real test", () => {
  for (const script of ["", "   ", "\t\n"]) {
    const result = run((root) =>
      writePkg(root, "packages/new", "@avuny/new", { test: script }),
    );
    assert.equal(result.status, 1, JSON.stringify(script));
    assert.match(result.stderr, /blank test script|no test script/);
  }
  const blankBuild = run((root) =>
    writePkg(root, "packages/new", "@avuny/new", { test: "vitest run", build: "  " }),
  );
  assert.equal(blankBuild.status, 1);
  assert.match(blankBuild.stderr, /blank build script/);
});

test("quoted separators stay inside the printed string", () => {
  for (const script of [
    'echo "placeholder; done"',
    "echo 'placeholder && done'",
    'echo "placeholder || done"',
  ]) {
    const result = run((root) =>
      writePkg(root, "packages/new", "@avuny/new", { test: script }),
    );
    assert.equal(result.status, 1, script);
    assert.match(result.stderr, /placeholder test script not allowlisted/);
  }
  const real = run((root) =>
    writePkg(root, "packages/real", "@avuny/real", {
      test: 'echo "a; b" && vitest run',
    }),
  );
  assert.equal(real.status, 0, real.stderr);
});

test("gate 035 bypass shapes fail closed", () => {
  for (const script of [
    "false || true",
    "true || vitest run",
    "vitest run || true",
    "echo ok\ntrue",
    'node -e "console.log(\\"placeholder\\")"',
    "node -e \"console.log('done');\"",
    "true # comment",
    "vitest run; true",
    "vitest run & true",
  ]) {
    const result = run((root) =>
      writePkg(root, "packages/new", "@avuny/new", { test: script }),
    );
    assert.equal(result.status, 1, script);
  }
  // A no-op after && only runs on success, so it cannot mask failure.
  const real = run((root) =>
    writePkg(root, "packages/real", "@avuny/real", { test: "vitest run && echo done" }),
  );
  assert.equal(real.status, 0, real.stderr);
});

test("second gate round false-greens fail closed", () => {
  for (const script of [
    "# placeholder",
    "exit 0; vitest run",
    "exit 0 && vitest run",
    "exit; vitest run",
    "vitest run; echo placeholder && echo done",
    "true >/dev/null",
    "true 2>/dev/null",
    "command true",
    "vitest run | true",
    "(true)",
  ]) {
    const result = run((root) =>
      writePkg(root, "packages/new", "@avuny/new", { test: script }),
    );
    assert.equal(result.status, 1, script);
  }
});

test("redirection is not backgrounding and stays allowed", () => {
  for (const script of [
    "vitest run 2>&1",
    "vitest run >&2",
    "vitest run &>test.log",
    "echo start && vitest run",
  ]) {
    const result = run((root) =>
      writePkg(root, "packages/real", "@avuny/real", { test: script }),
    );
    assert.equal(result.status, 0, `${script}: ${result.stderr}`);
  }
});

test("allowlisted debt line names an owner field", () => {
  const result = run((root) =>
    writePkg(root, "packages/real", "@avuny/real", { test: "vitest run" }),
  );
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /allowlisted-placeholder: @avuny\/sync — owner: /);
});

test("console.log with an expression argument is real code, not a no-op", () => {
  const result = run((root) =>
    writePkg(root, "packages/real", "@avuny/real", {
      test: "node -e \"console.log(require('node:assert').strictEqual(1, 1))\"",
    }),
  );
  assert.equal(result.status, 0, result.stderr);
});
