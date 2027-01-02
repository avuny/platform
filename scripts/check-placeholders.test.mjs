// Behaviour tests for scripts/check-placeholders.mjs (#84 item 6).
// The guard reads process.cwd(), so each case builds a temp tree:
// the 14 allowlisted scaffolds (labelled placeholders, or the stale
// check fires) plus the package under test.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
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
  try {
    subject(root);
    try {
      const stdout = execFileSync("node", [guard], { cwd: root, encoding: "utf8" });
      return { status: 0, stdout, stderr: "" };
    } catch (error) {
      return { status: error.status, stdout: error.stdout ?? "", stderr: error.stderr ?? "" };
    }
  } finally {
    // Gate 8272373043 F6: fixture trees must not accumulate in /tmp.
    rmSync(root, { recursive: true, force: true });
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
    "echo start && vitest run",
    // A sole/final exec hands the shell to the runner: status kept.
    "exec vitest run",
    // Whole-token anchoring is covered by the seventeenth gate
    // round below: unrecognised names fail closed there.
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

test("third gate round false-greens fail closed (8254948013)", () => {
  for (const script of [
    // Bash-only &> backgrounds the runner under POSIX sh.
    "vitest run &>test.log",
    "vitest run &>>test.log",
    "true &>test.log",
    // Non-final exec replaces the shell; the runner never starts.
    "exec true; vitest run",
    "exec true && vitest run",
    // Negation inverts a failing runner; conditionals skip it.
    "! vitest run",
    "if false; then vitest run; fi",
    "for f in x; do vitest run; done",
    "{ vitest run; }",
    "eval 'exit 0'; vitest run",
    // Inline interpreters and trivial commands prove nothing alone.
    'node -e "process.exit(0)"',
    "node -e \"console.log(require('node:assert').strictEqual(1, 1))\"",
    "sh -c 'exit 0'",
    "bash -c 'vitest run'",
    "python3 -c 'pass'",
    "test 1 = 1",
    "sleep 0",
    "pwd",
    "ls -la",
    "env FOO=1 true",
    "timeout 5 true",
    "npx true",
    "/bin/true",
    ">test.log",
    "vitest run; >test.log",
  ]) {
    const result = run((root) =>
      writePkg(root, "packages/new", "@avuny/new", { test: script }),
    );
    assert.equal(result.status, 1, script);
  }
  // Real code in a file stays real; prep segments before a runner
  // do not turn the script into a placeholder.
  for (const script of [
    "cd packages/x && vitest run",
    "export CI=1 && vitest run",
    "timeout 60 vitest run",
  ]) {
    const result = run((root) =>
      writePkg(root, "packages/real", "@avuny/real", { test: script }),
    );
    assert.equal(result.status, 0, `${script}: ${result.stderr}`);
  }
});

test("fourth gate round info commands fail closed (8255670002)", () => {
  for (const script of [
    // The gate's four reproduced scripts.
    "pnpm --version",
    "git status",
    "vitest run; pnpm --version",
    "vitest run; git status",
    // Kin: version/help-only forms of any tool, standalone or suffix.
    "npm --version",
    "yarn -v",
    "node --version",
    "git --version",
    "git version",
    "git status --porcelain",
    "vitest --help",
    "pnpm help",
    "vitest run; npm -v",
    "vitest run; git status --short",
    "vitest run && echo done; pnpm --version",
  ]) {
    const result = run((root) =>
      writePkg(root, "packages/new", "@avuny/new", { test: script }),
    );
    assert.equal(result.status, 1, script);
  }
  // A real subcommand keeps the segment real, and an info command
  // after && only runs when the runner already succeeded.
  for (const script of [
    "vitest run --help",
    "vitest run && pnpm --version",
  ]) {
    const result = run((root) =>
      writePkg(root, "packages/real", "@avuny/real", { test: script }),
    );
    assert.equal(result.status, 0, `${script}: ${result.stderr}`);
  }
});

test("fifth gate round false-greens fail closed (8257168751)", () => {
  for (const script of [
    // A comment after a control operator is still a comment.
    "true;# comment",
    "vitest run; true;# comment",
    "vitest run; true&# comment",
    // Substitution stays shell-active inside double quotes, and a
    // bare expansion in command position runs nothing.
    '"$(printf true)"',
    '"`printf true`"',
    'vitest run; "$(printf true)"',
    '"${UNSET_XYZ:-true}"',
    "${UNSET_XYZ:-true}",
    "$UNSET_XYZ",
    "vitest run; $UNSET_XYZ",
    // Zero-argument wrappers and assignment-only segments succeed
    // without running anything, standalone or masking a runner.
    "exec",
    "exec >/dev/null",
    "nice",
    "command exec",
    "command nice",
    "ionice",
    "prlimit",
    "break",
    "FOO=bar",
    'FOO="a b"',
    "vitest run; FOO=bar",
    "vitest run; exec",
    "vitest run; nice",
  ]) {
    const result = run((root) =>
      writePkg(root, "packages/new", "@avuny/new", { test: script }),
    );
    assert.equal(result.status, 1, script);
  }
  // The same wrappers in front of a real runner stay real, and
  // single-quoted substitution text is inert.
  for (const script of [
    "exec vitest run",
    "nice vitest run",
    "nice -n 5 vitest run",
    "FOO=bar vitest run",
    "vitest run && echo '$(not run)'",
  ]) {
    const result = run((root) =>
      writePkg(root, "packages/real", "@avuny/real", { test: script }),
    );
    assert.equal(result.status, 0, `${script}: ${result.stderr}`);
  }
});

test("sixth gate round empty runs fail closed (8257886464)", () => {
  for (const script of [
    // The gate's three reproduced scripts.
    "node --test",
    "vitest run --passWithNoTests",
    "npm run",
    // Kin: no-target / empty-run / list-only forms, standalone or
    // as a masking suffix.
    "node --test --test-reporter=spec",
    "node --test missing.test.mjs",
    "node --test 'src/**/*.test.mjs'",
    "vitest run --pass-with-no-tests",
    "vitest --passWithNoTests=true",
    "jest --passWithNoTests",
    "npx vitest run --passWithNoTests",
    "vitest list",
    "jest --listTests",
    "npm run-script",
    "pnpm run",
    "yarn run",
    "bun run",
    "npm",
    "pnpm",
    "vitest run; node --test",
    "vitest run; npm run",
  ]) {
    const result = run((root) =>
      writePkg(root, "packages/new", "@avuny/new", { test: script }),
    );
    assert.equal(result.status, 1, script);
  }
  // An empty directory target proves nothing either.
  const emptyDir = run((root) => {
    writePkg(root, "packages/new", "@avuny/new", { test: "node --test tests/" });
    mkdirSync(join(root, "packages/new/tests"), { recursive: true });
  });
  assert.equal(emptyDir.status, 1, "node --test tests/ (empty)");
  // Named, present targets and real runner forms stay real.
  for (const script of [
    "vitest run --passWithNoTests=false",
    "npm run test:unit",
    "pnpm run test:unit",
    "vitest run && node --test unit.test.mjs",
  ]) {
    const result = run((root) => {
      writePkg(root, "packages/real", "@avuny/real", {
        test: script, "test:unit": "node --test unit.test.mjs",
      });
      writeFileSync(join(root, "packages/real/unit.test.mjs"), "import { test } from \"node:test\";\ntest(\"x\", () => { assert.ok(true); });\n");
    });
    assert.equal(result.status, 0, `${script}: ${result.stderr}`);
  }
  const present = run((root) => {
    writePkg(root, "packages/real", "@avuny/real", {
      test: "node --test unit.test.mjs",
    });
    writeFileSync(join(root, "packages/real/unit.test.mjs"), "import { test } from \"node:test\";\ntest(\"x\", () => { assert.ok(true); });\n");
  });
  assert.equal(present.status, 0, present.stderr);
});

test("seventh gate round manager globals and empty targets fail closed (8262334905)", () => {
  // F1: global options before a bare run, every manager, standalone
  // and as a masking suffix.
  for (const script of [
    "npm --silent run",
    "npm -s run",
    "npm --prefix . run",
    "npm --prefix=. run",
    "npm --silent run-script",
    "pnpm --filter @avuny/x run",
    "pnpm --workspace-root run",
    "yarn --cwd . run",
    "bun --cwd . run",
    "vitest run; npm --silent run",
  ]) {
    const result = run((root) =>
      writePkg(root, "packages/new", "@avuny/new", { test: script }),
    );
    assert.equal(result.status, 1, script);
  }
  // Real script names behind globals, and npm's own test subcommand,
  // stay real.
  for (const script of [
    "npm --silent run test:unit",
    "pnpm --filter @avuny/x run test",
    "yarn --cwd . run test:unit",
  ]) {
    const result = run((root) =>
      writePkg(root, "packages/real", "@avuny/real", {
        test: script, "test:unit": "vitest run",
      }),
    );
    assert.equal(result.status, 0, `${script}: ${result.stderr}`);
  }
  // F2: a target with nothing that can run proves nothing — empty,
  // whitespace-only, comment-only, declaration-only, behind a
  // directory or a glob alike.
  for (const [script, files] of [
    ["node --test empty.test.mjs", { "empty.test.mjs": "" }],
    ["node --test empty.test.mjs", { "empty.test.mjs": "  \n\t\n" }],
    ["node --test empty.test.mjs", { "empty.test.mjs": "// todo: tests\n/* later */\n" }],
    ["node --test empty.test.mjs", { "empty.test.mjs": "export {};\nconst x = 1;\n" }],
    ["node --test tests/", { "tests/empty.test.mjs": "" }],
    ["node --test tests/", { "tests/README.md": "# tests\n" }],
    ["node --test 'src/*.test.mjs'", { "src/empty.test.mjs": "" }],
  ]) {
    const result = run((root) => {
      writePkg(root, "packages/new", "@avuny/new", { test: script });
      for (const [rel, body] of Object.entries(files)) {
        mkdirSync(join(root, "packages/new", rel, ".."), { recursive: true });
        writeFileSync(join(root, "packages/new", rel), body);
      }
    });
    assert.equal(result.status, 1, `${script} ${JSON.stringify(files)}`);
  }
  // A real test body stays real, named, in a directory, or globbed.
  const body = "import { test } from \"node:test\";\ntest(\"x\", () => { assert.ok(true); });\n";
  for (const [script, files] of [
    ["node --test unit.test.mjs", { "unit.test.mjs": body }],
    ["node --test tests/", { "tests/unit.test.mjs": body }],
    ["node --test 'src/*.test.mjs'", { "src/unit.test.mjs": body }],
  ]) {
    const result = run((root) => {
      writePkg(root, "packages/real", "@avuny/real", { test: script });
      for (const [rel, content] of Object.entries(files)) {
        mkdirSync(join(root, "packages/real", rel, ".."), { recursive: true });
        writeFileSync(join(root, "packages/real", rel), content);
      }
    });
    assert.equal(result.status, 0, `${script}: ${result.stderr}`);
  }
});

test("eighth gate round import-only targets prove nothing (8263808658)", () => {
  // Zero registered tests, however busy the file looks: import-only,
  // require-only, assert-only, a registration hidden in a string or
  // comment, a member `.test(` call, a `function test(` declaration,
  // and skip/todo-only registrations all exit 0 under node --test
  // having run zero test cases.
  for (const body of [
    'import { test } from "node:test";\n',
    'const { test } = require("node:test");\n',
    'import assert from "node:assert/strict";\nassert.equal(1, 1);\n',
    'console.log("test(\\"x\\", () => { assert.ok(true); })");\n',
    '// test("x", () => { assert.ok(true); });\nexport {};\n',
    'const ok = /x/.test("x");\nif (!ok) throw new Error("x");\n',
    "function test() {}\ntest();\n",
    'import { test } from "node:test";\ntest.skip("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\ntest.todo("x");\n',
  ]) {
    const result = run((root) => {
      writePkg(root, "packages/new", "@avuny/new", {
        test: "node --test unit.test.mjs",
      });
      writeFileSync(join(root, "packages/new/unit.test.mjs"), body);
    });
    assert.equal(result.status, 1, body);
  }
  // The same zero-test file behind a directory or a glob alike.
  for (const [script, rel] of [
    ["node --test tests/", "tests/unit.test.mjs"],
    ["node --test 'src/*.test.mjs'", "src/unit.test.mjs"],
  ]) {
    const result = run((root) => {
      writePkg(root, "packages/new", "@avuny/new", { test: script });
      mkdirSync(join(root, "packages/new", rel, ".."), { recursive: true });
      writeFileSync(
        join(root, "packages/new", rel),
        'import { test } from "node:test";\n',
      );
    });
    assert.equal(result.status, 1, script);
  }
  // Real registrations stay real, every spelling node:test offers.
  for (const body of [
    'import { test } from "node:test";\ntest("x", () => { assert.ok(true); });\n',
    'import { it } from "node:test";\nit("x", () => { assert.ok(true); });\n',
    'import { describe, it } from "node:test";\ndescribe("x", () => { it("y", () => { assert.ok(true); }); });\n',
    'import { suite, it } from "node:test";\nsuite("x", () => { it("y", () => { assert.ok(true); }); });\n',
    'import { test } from "node:test";\ntest.only("x", () => { assert.ok(true); });\n',
  ]) {
    const result = run((root) => {
      writePkg(root, "packages/real", "@avuny/real", {
        test: "node --test unit.test.mjs",
      });
      writeFileSync(join(root, "packages/real/unit.test.mjs"), body);
    });
    assert.equal(result.status, 0, `${body}: ${result.stderr}`);
  }
});

test("ninth gate round unexecuted registrations prove nothing (8265883778)", () => {
  // A registration that never runs when the file loads registers
  // zero tests and exits 0: inside an uninvoked helper, a false
  // branch, a loop, a guarded expression, after a top-level exit,
  // or behind a shadowed binding (destructured, imported from
  // elsewhere, reassigned). An empty describe/suite likewise.
  for (const body of [
    'import { test } from "node:test";\nfunction neverCalled() {\n  test("decoy", () => { assert.ok(true); });\n}\n',
    'const { test } = { test() {} };\ntest("decoy", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\nif (false) { test("x", () => { assert.ok(true); }); }\n',
    'import { test } from "node:test";\nif (false) test("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\nfor (const x of []) test("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\nfalse && test("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\nconst register = () => test("x", () => { assert.ok(true); });\n',
    'import { test } from "./fake.mjs";\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\ntest = () => { assert.ok(true); };\ntest("x", () => { assert.ok(true); });\n',
    'const [test] = [() => { assert.ok(true); }];\ntest("x", () => { assert.ok(true); });\n',
    'import { describe } from "node:test";\ndescribe("x", () => { assert.ok(true); });\n',
    'import { describe, it } from "node:test";\ndescribe("x", () => { function h() { it("y", () => { assert.ok(true); }); } });\n',
    'import { test } from "node:test";\nprocess.exit(0);\ntest("x", () => { assert.ok(true); });\n',
  ]) {
    const result = run((root) => {
      writePkg(root, "packages/new", "@avuny/new", {
        test: "node --test unit.test.mjs",
      });
      writeFileSync(join(root, "packages/new/unit.test.mjs"), body);
    });
    assert.equal(result.status, 1, body);
  }
  // Unguarded top-level registrations stay real, every binding
  // spelling node:test offers, and a conditional setup block before
  // them does not poison the proof.
  for (const body of [
    'import { test } from "node:test";\ntest("x", () => { assert.ok(true); });\n',
    'const { test } = require("node:test");\ntest("x", () => { assert.ok(true); });\n',
    'const test = require("node:test");\ntest("x", () => { assert.ok(true); });\n',
    'import test from "node:test";\ntest("x", () => { assert.ok(true); });\n',
    'import { describe, it } from "node:test";\ndescribe("x", () => { it("y", () => { assert.ok(true); }); });\n',
    'import { suite, it } from "node:test";\nsuite("x", () => { it("y", () => { assert.ok(true); }); });\n',
    'import { test } from "node:test";\nif (process.env.X) { console.log("setup"); }\ntest("x", () => { assert.ok(true); });\n',
  ]) {
    const result = run((root) => {
      writePkg(root, "packages/real", "@avuny/real", {
        test: "node --test unit.test.mjs",
      });
      writeFileSync(join(root, "packages/real/unit.test.mjs"), body);
    });
    assert.equal(result.status, 0, `${body}: ${result.stderr}`);
  }
});

test("tenth gate round semicolonless early exits prove nothing (8267294914)", () => {
  // ASI separates the exit from the registration just as a semicolon
  // does: both gate fixtures register zero tests and exit 0. Kin:
  // trailing comment, exit not starting its statement, member-access
  // spellings, and a label colon (unconditional, unlike a ternary).
  for (const body of [
    'import { test } from "node:test"\nprocess.exit(0)\ntest("never registers", () => { assert.ok(true); })\n',
    'import { test } from "node:test"\nprocess.exit(0) // done\ntest("x", () => { assert.ok(true); })\n',
    'import { test } from "node:test";\nconst x = process.exit(0)\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\nprocess . exit (0)\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\nprocess["exit"](0);\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\ndone: process.exit(0);\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\nif (false)\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\nfalse &&\ntest("x", () => { assert.ok(true); });\n',
  ]) {
    const result = run((root) => {
      writePkg(root, "packages/new", "@avuny/new", {
        test: "node --test unit.test.mjs",
      });
      writeFileSync(join(root, "packages/new/unit.test.mjs"), body);
    });
    assert.equal(result.status, 1, body);
  }
  // The CommonJS gate fixture, in a .cjs target where top-level
  // `return` is valid and the registration after it never runs.
  const cjs = run((root) => {
    writePkg(root, "packages/new", "@avuny/new", {
      test: "node --test unit.test.cjs",
    });
    writeFileSync(
      join(root, "packages/new/unit.test.cjs"),
      'const { test } = require("node:test")\nreturn\ntest("never registers", () => { assert.ok(true); })\n',
    );
  });
  assert.equal(cjs.status, 1, cjs.stdout);
  // Semicolonless real registrations, a guarded conditional exit, and
  // an exit after registration all stay real.
  for (const body of [
    'import { test } from "node:test"\ntest("x", () => { assert.ok(true); })\n',
    'import { test } from "node:test";\nif (false) process.exit(0);\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\nif (false)\nprocess.exit(0);\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test"\ntest("x", () => { assert.ok(true); })\nprocess.exit(0)\n',
  ]) {
    const result = run((root) => {
      writePkg(root, "packages/real", "@avuny/real", {
        test: "node --test unit.test.mjs",
      });
      writeFileSync(join(root, "packages/real/unit.test.mjs"), body);
    });
    assert.equal(result.status, 0, `${body}: ${result.stderr}`);
  }
});

test("eleventh gate round false-greens fail closed (8268836634)", () => {
  // F2: a leading redirection is grammar, not a different command —
  // the underlying no-op classifies, interleaved with assignments
  // and wrappers, fd-duplication included. A leading redirection
  // before a non-final exit/exec still skips the runner.
  for (const script of [
    ">/dev/null echo ok",
    "2>/dev/null echo ok",
    "> /dev/null echo ok",
    ">>test.log true",
    "</dev/null echo ok",
    "2>&1 echo ok",
    ">&2 echo ok",
    "FOO=1 >/dev/null echo ok",
    ">/dev/null FOO=1 echo ok",
    "command >/dev/null echo ok",
    ">/dev/null exit 0; vitest run",
    ">/dev/null exec true; vitest run",
    "vitest run; >/dev/null echo done",
  ]) {
    const result = run((root) =>
      writePkg(root, "packages/new", "@avuny/new", { test: script }),
    );
    assert.equal(result.status, 1, script);
  }
  // A real runner behind a leading redirection stays real.
  for (const script of [
    ">/dev/null vitest run",
    "2>test.log vitest run",
    "FOO=1 >/dev/null vitest run",
  ]) {
    const result = run((root) =>
      writePkg(root, "packages/real", "@avuny/real", { test: script }),
    );
    assert.equal(result.status, 0, `${script}: ${result.stderr}`);
  }
  // F1: optional chaining at the property, computed and call
  // boundaries still exits before a later registration.
  for (const body of [
    'import { test } from "node:test";\nprocess?.exit(0);\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\nprocess.exit?.(0);\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\nprocess?.exit?.(0);\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\nprocess?.["exit"](0);\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\nprocess["exit"]?.(0);\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\nprocess?.abort();\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\nprocess?.exit.call(null, 0);\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test"\nprocess?.exit(0)\ntest("x", () => { assert.ok(true); })\n',
  ]) {
    const result = run((root) => {
      writePkg(root, "packages/new", "@avuny/new", {
        test: "node --test unit.test.mjs",
      });
      writeFileSync(join(root, "packages/new/unit.test.mjs"), body);
    });
    assert.equal(result.status, 1, body);
  }
  // Guarded optional-chained exits and optional-chained
  // registrations stay real.
  for (const body of [
    'import { test } from "node:test";\nif (false) process?.exit(0);\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\ntest?.("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\ntest("x", () => { assert.ok(true); });\nprocess?.exit(0);\n',
  ]) {
    const result = run((root) => {
      writePkg(root, "packages/real", "@avuny/real", {
        test: "node --test unit.test.mjs",
      });
      writeFileSync(join(root, "packages/real/unit.test.mjs"), body);
    });
    assert.equal(result.status, 0, `${body}: ${result.stderr}`);
  }
});

test("twelfth gate round false-greens fail closed (8270354573)", () => {
  // F1: an early exit is exempt only behind a guard proven not to
  // execute. Always-true and unknown branches, loops, ternaries and
  // short-circuits — bare or in a block — poison a later
  // registration.
  for (const body of [
    'import { test } from "node:test";\nif (true) process.exit(0);\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\nif (true) { process.exit(0); }\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\nif (process.env.CI) process.exit(0);\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\n{ process.exit(0); }\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\nwhile (true) process.exit(0);\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\nfor (;;) { process.exit(0); }\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\ndo process.exit(0); while (false);\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\ntrue && process.exit(0);\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\nfalse || process.exit(0);\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\ntrue ? process.exit(0) : 0;\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\nfalse ? 0 : process.exit(0);\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\nif (false) {} else process.exit(0);\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\ntry { process.exit(0); } catch {}\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\ntry { throw new Error("x"); } catch { process.exit(0); }\ntest("x", () => { assert.ok(true); });\n',
    // F2: template interpolations are executable code; template
    // text alone is not a registration.
    'import { test } from "node:test";\nconst s = `x${process.exit(0)}`;\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\nconst s = `x${`y${process.exit(0)}`}`;\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\nconst s = String.raw`x${process.exit(0)}`;\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\nconst s = `test("fake", () => { assert.ok(true); })`;\n',
  ]) {
    const result = run((root) => {
      writePkg(root, "packages/new", "@avuny/new", {
        test: "node --test unit.test.mjs",
      });
      writeFileSync(join(root, "packages/new/unit.test.mjs"), body);
    });
    assert.equal(result.status, 1, body);
  }
  // Proven-skipped exits, exits in uninvoked bodies, and harmless
  // template interpolations stay real.
  for (const body of [
    'import { test } from "node:test";\nif (false) process.exit(0);\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\nif (false) { process.exit(0); }\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\nwhile (false) process.exit(0);\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\nfalse && process.exit(0);\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\ntrue || process.exit(0);\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\nfalse ? process.exit(0) : 0;\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\nif (true) {} else process.exit(0);\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\nfunction helper() { process.exit(0); }\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\nconst o = { m() { process.exit(0); } };\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\ntry { JSON.parse("{}"); } catch { process.exit(1); }\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\nconst s = `x${1 + 1} process.exit(0)`;\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\nconst s = `x${"process.exit(0)"}`;\ntest("x", () => { assert.ok(true); });\n',
  ]) {
    const result = run((root) => {
      writePkg(root, "packages/real", "@avuny/real", {
        test: "node --test unit.test.mjs",
      });
      writeFileSync(join(root, "packages/real/unit.test.mjs"), body);
    });
    assert.equal(result.status, 0, `${body}: ${result.stderr}`);
  }
  // F3: value-taking Node options before --test are flag values,
  // not a different command — a zero-registration target behind
  // them still proves nothing, for each supported spelling.
  for (const script of [
    "node --require ./setup.cjs --test no-tests.test.mjs",
    "node --import ./setup.mjs --test no-tests.test.mjs",
    "node -r ./setup.cjs --test no-tests.test.mjs",
    "node --require=./setup.cjs --test no-tests.test.mjs",
    "node --conditions dev --test no-tests.test.mjs",
    "node --max-old-space-size 512 --test no-tests.test.mjs",
    "node --env-file .env --test no-tests.test.mjs",
    "node --require ./setup.cjs --test",
  ]) {
    const result = run((root) => {
      writePkg(root, "packages/new", "@avuny/new", { test: script });
      writeFileSync(join(root, "packages/new/setup.cjs"), "module.exports = {};\n");
      writeFileSync(join(root, "packages/new/setup.mjs"), "export {};\n");
      writeFileSync(join(root, "packages/new/.env"), "");
      writeFileSync(
        join(root, "packages/new/no-tests.test.mjs"),
        'import "./setup.mjs";\n',
      );
    });
    assert.equal(result.status, 1, script);
  }
  // The same flags in front of a real registration stay real.
  for (const script of [
    "node --require ./setup.cjs --test unit.test.mjs",
    "node --import=./setup.mjs --test unit.test.mjs",
    "node --no-warnings --require ./setup.cjs --test unit.test.mjs",
  ]) {
    const result = run((root) => {
      writePkg(root, "packages/real", "@avuny/real", { test: script });
      writeFileSync(join(root, "packages/real/setup.cjs"), "module.exports = {};\n");
      writeFileSync(join(root, "packages/real/setup.mjs"), "export {};\n");
      writeFileSync(
        join(root, "packages/real/unit.test.mjs"),
        'import { test } from "node:test";\ntest("x", () => { assert.ok(true); });\n',
      );
    });
    assert.equal(result.status, 0, `${script}: ${result.stderr}`);
  }
});

test("thirteenth gate round false-greens fail closed (8272373043)", () => {
  // F1: a registration skipped/todo'd through its options object,
  // or with no handler, registers zero running tests.
  for (const body of [
    'import { test } from "node:test";\ntest("never executes", { skip: true }, () => { assert.ok(true); });\n',
    'import { test } from "node:test";\ntest("x", { todo: true }, () => { assert.ok(true); });\n',
    'import { test } from "node:test";\ntest("x", { skip: "later" }, () => { assert.ok(true); });\n',
    'import { test } from "node:test";\ntest("x", { skip: process.env.CI }, () => { assert.ok(true); });\n',
    'import { test } from "node:test";\nconst skip = true;\ntest("x", { skip }, () => { assert.ok(true); });\n',
    'import { test } from "node:test";\nconst opts = { skip: true };\ntest("x", { ...opts }, () => { assert.ok(true); });\n',
    'import { test } from "node:test";\ntest("x", { ["skip"]: true }, () => { assert.ok(true); });\n',
    'import { test } from "node:test";\ntest("x", { "skip": true }, () => { assert.ok(true); });\n',
    'import { test } from "node:test";\nconst opts = { skip: true };\ntest("x", opts, () => { assert.ok(true); });\n',
    'import { test } from "node:test";\ntest("x");\n',
    'import { test } from "node:test";\ntest("x", { skip: false });\n',
    'import { test } from "node:test";\ntest.only("x", { skip: true }, () => { assert.ok(true); });\n',
    'import { describe, it } from "node:test";\ndescribe("x", { skip: true }, () => { it("y", () => { assert.ok(true); }); });\n',
    'import { describe, it } from "node:test";\ndescribe("x", () => { it("y", { todo: true }, () => { assert.ok(true); }); });\n',
    // F2: an exit inside a function invoked at load exits before
    // any later registration, whatever the invocation shape.
    'import { test } from "node:test";\n(() => process.exit(0))();\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\n(() => { process.exit(0); })();\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\n(function () { process.exit(0); })();\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\n!function () { process.exit(0); }();\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\nfunction helper() { process.exit(0); }\nhelper();\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\nconst helper = () => process.exit(0);\nhelper();\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\nconst helper = function () { process.exit(0); };\nhelper();\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\nfunction helper() { process.exit(0); }\n[1].forEach(helper);\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\n[1].forEach(() => process.exit(0));\ntest("x", () => { assert.ok(true); });\n',
    'import { test, before } from "node:test";\nbefore(() => process.exit(0));\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\nconst o = { m() { process.exit(0); } };\no.m();\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\nconst o = { get x() { process.exit(0); } };\no.x;\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\nconst o = { m: () => process.exit(0) };\no.m();\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\nclass C { constructor() { process.exit(0); } }\nnew C();\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\nclass C { static x = process.exit(0); }\ntest("x", () => { assert.ok(true); });\n',
    'import { describe, it } from "node:test";\ndescribe("x", () => { process.exit(0); it("y", () => { assert.ok(true); }); });\n',
    'import { describe, it } from "node:test";\ndescribe("x", () => { return; it("y", () => { assert.ok(true); }); });\n',
  ]) {
    const result = run((root) => {
      writePkg(root, "packages/new", "@avuny/new", {
        test: "node --test unit.test.mjs",
      });
      writeFileSync(join(root, "packages/new/unit.test.mjs"), body);
    });
    assert.equal(result.status, 1, body);
  }
  // Proven-running options, proven-uninvoked bodies, exits inside
  // a test body, both-arms registration, and destructured/default
  // parameters all stay real.
  for (const body of [
    'import { test } from "node:test";\ntest("x", { skip: false, todo: false }, () => { assert.ok(true); });\n',
    'import { test } from "node:test";\ntest("x", { timeout: 1000, concurrency: true }, () => { assert.ok(true); });\n',
    'import { test } from "node:test";\nconst handler = () => { assert.ok(true); };\ntest("x", handler);\n',
    'import { test } from "node:test";\nfunction helper() { process.exit(0); }\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\nconst helper = () => process.exit(0);\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\nconst o = { m() { process.exit(0); } };\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\ntest("x", () => { assert.ok(true); process.exit(0); });\n',
    'import { test } from "node:test";\nfunction helper() { assert.ok(true); process.exit(0); }\ntest("x", () => { helper(); });\n',
    'import { test } from "node:test";\nfunction helper() { process.exit(0); }\nif (false) helper();\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\nif (process.env.X) { test("a", () => { assert.ok(true); }); } else { test("b", () => { assert.ok(true); }); }\n',
    'import { test } from "node:test";\nasync function helper({ a } = {}) { return a; }\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\nconst o = { m(x = 1) { return x; } };\ntest("x", () => { assert.ok(true); });\n',
  ]) {
    const result = run((root) => {
      writePkg(root, "packages/real", "@avuny/real", {
        test: "node --test unit.test.mjs",
      });
      writeFileSync(join(root, "packages/real/unit.test.mjs"), body);
    });
    assert.equal(result.status, 0, `${body}: ${result.stderr}`);
  }
  // F3: a same-package alias is judged by its leaf script,
  // recursively; cycles and unresolved aliases fail closed, and
  // a placeholder in a `test:*` body fails in its own right.
  for (const scripts of [
    { test: "pnpm run test:unit", "test:unit": "echo ok" },
    { test: "npm run test:unit", "test:unit": "echo ok" },
    { test: "yarn run test:unit", "test:unit": "echo ok" },
    { test: "bun run test:unit", "test:unit": "echo ok" },
    { test: "pnpm test:unit", "test:unit": "echo ok" },
    { test: "yarn test:unit", "test:unit": "echo ok" },
    { test: "pnpm run test:a", "test:a": "pnpm run test:b", "test:b": "echo ok" },
    { test: "pnpm run test:a", "test:a": "pnpm run test" },
    { test: "pnpm run test" },
    { test: "pnpm run test:missing" },
    { test: "pnpm run test:unit -- --passWithNoTests", "test:unit": "vitest run" },
    { test: "pnpm run test:unit", "test:unit": "vitest run; true" },
    { test: "vitest run", "test:unit": "echo ok" },
    { test: "vitest run", build: "npm run test:unit", "test:unit": "echo ok" },
  ]) {
    const result = run((root) =>
      writePkg(root, "packages/new", "@avuny/new", scripts),
    );
    assert.equal(result.status, 1, JSON.stringify(scripts));
  }
  // An alias to a real leaf, a chain of aliases, and a variant
  // script with a real body stay real.
  for (const scripts of [
    { test: "pnpm run test:unit", "test:unit": "vitest run" },
    { test: "pnpm run test:a", "test:a": "npm run test:b", "test:b": "vitest run" },
    { test: "vitest run", "test:watch": "vitest" },
  ]) {
    const result = run((root) =>
      writePkg(root, "packages/real", "@avuny/real", scripts),
    );
    assert.equal(result.status, 0, `${JSON.stringify(scripts)}: ${result.stderr}`);
  }
  // An allowlisted scaffold delegating to its labelled leaf keeps
  // its allowlist entry honest.
  const scaffold = run((root) =>
    writePkg(root, "scaffolds/sync", "@avuny/sync", {
      test: "pnpm run test:unit",
      "test:unit": "node -e \"console.log('test placeholder: @avuny/sync')\"",
    }),
  );
  assert.equal(scaffold.status, 0, scaffold.stderr);
});

test("fourteenth gate round accessor/method skip fails closed (8273319419)", () => {
  // F1: only a simple data property can prove an options object
  // running. Getter/method-backed skip/todo (Node reads them truthy
  // and skips), every other non-simple property form, and
  // __proto__ (inherited skip) fail closed, at top level and
  // inside describe.
  for (const body of [
    'import { test } from "node:test";\ntest("x", { get skip() { return true; } }, () => { assert.ok(true); });\n',
    'import { test } from "node:test";\ntest("x", { skip() { return true; } }, () => { assert.ok(true); });\n',
    'import { test } from "node:test";\ntest("x", { get todo() { return true; } }, () => { assert.ok(true); });\n',
    'import { test } from "node:test";\ntest("x", { async skip() { return true; } }, () => { assert.ok(true); });\n',
    'import { test } from "node:test";\ntest("x", { *skip() { yield true; } }, () => { assert.ok(true); });\n',
    'import { test } from "node:test";\ntest("x", { set skip(v) {} }, () => { assert.ok(true); });\n',
    'import { test } from "node:test";\ntest("x", { get "skip"() { return true; } }, () => { assert.ok(true); });\n',
    'import { test } from "node:test";\ntest("x", { "skip"() { return true; } }, () => { assert.ok(true); });\n',
    'import { test } from "node:test";\ntest("x", { get timeout() { return 1; } }, () => { assert.ok(true); });\n',
    'import { test } from "node:test";\ntest("x", { __proto__: { skip: true } }, () => { assert.ok(true); });\n',
    'import { test } from "node:test";\ntest("x", { sk\\u0069p: true }, () => { assert.ok(true); });\n',
    'import { describe, it } from "node:test";\ndescribe("x", { get skip() { return true; } }, () => { it("y", () => { assert.ok(true); }); });\n',
    'import { describe, it } from "node:test";\ndescribe("x", () => { it("y", { todo() { return true; } }, () => { assert.ok(true); }); });\n',
  ]) {
    const result = run((root) => {
      writePkg(root, "packages/new", "@avuny/new", {
        test: "node --test unit.test.mjs",
      });
      writeFileSync(join(root, "packages/new/unit.test.mjs"), body);
    });
    assert.equal(result.status, 1, body);
  }
  // Simple data properties (proven-false skip/todo, other options,
  // shorthand non-skip) stay real.
  for (const body of [
    'import { test } from "node:test";\ntest("x", { skip: false, timeout: 1000 }, () => { assert.ok(true); });\n',
    'import { test } from "node:test";\nconst concurrency = true;\ntest("x", { concurrency }, () => { assert.ok(true); });\n',
  ]) {
    const result = run((root) => {
      writePkg(root, "packages/real", "@avuny/real", {
        test: "node --test unit.test.mjs",
      });
      writeFileSync(join(root, "packages/real/unit.test.mjs"), body);
    });
    assert.equal(result.status, 0, `${body}: ${result.stderr}`);
  }
});

test("fifteenth gate round quoted words and file runners fail closed (8274704847)", () => {
  // F1: quoting/escaping the command word does not hide a no-op,
  // standalone, behind wrappers/prefixes, as a masking suffix, in
  // empty-run/info forms, or in an alias manager.
  for (const script of [
    "'true'", '"true"', "t\\ru\\e", "t''rue", '"tr"ue', "'/bin/true'",
    "'echo' ok", "command 'true'", "env 'true'", "nice 'true'",
    "FOO=1 'echo' ok", ">/dev/null 'true'", "'exit' 0",
    "vitest run; 'true'", "'vitest' --passWithNoTests",
    "'npm' run", "'git' status", "'node' -e \"process.exit(0)\"",
  ]) {
    const result = run((root) =>
      writePkg(root, "packages/new", "@avuny/new", { test: script }),
    );
    assert.equal(result.status, 1, script);
  }
  const quotedAlias = run((root) =>
    writePkg(root, "packages/new", "@avuny/new", {
      test: "'pnpm' run test:unit", "test:unit": "echo ok",
    }),
  );
  assert.equal(quotedAlias.status, 1, quotedAlias.stderr);
  // A quoted/escaped real runner, a quoted argument, and an
  // assignment with a spaced value stay real.
  for (const script of [
    "'vitest' run", '"vitest" run', "v\\itest run",
    'vitest run --testNamePattern "true story"',
    'FOO="a b" vitest run',
  ]) {
    const result = run((root) =>
      writePkg(root, "packages/real", "@avuny/real", { test: script }),
    );
    assert.equal(result.status, 0, `${script}: ${result.stderr}`);
  }
  // F2: a file-backed runner whose entry proves nothing fails
  // closed — JS kin, shell, other interpreters, a directly executed
  // script, and a missing entry alike.
  for (const [script, files] of [
    ["node scripts/no-op.mjs", { "scripts/no-op.mjs": "process.exit(0);\n" }],
    ["node scripts/no-op.mjs", { "scripts/no-op.mjs": "console.log('ok');\n" }],
    ["node scripts/missing.mjs", {}],
    ["bun scripts/no-op.mjs", { "scripts/no-op.mjs": "process.exit(0);\n" }],
    ["tsx scripts/no-op.ts", { "scripts/no-op.ts": "process.exit(0);\n" }],
    ["deno run scripts/no-op.ts", { "scripts/no-op.ts": "Deno.exit(0);\n" }],
    ["node --require ./setup.cjs scripts/no-op.mjs",
      { "setup.cjs": "", "scripts/no-op.mjs": "process.exit(0);\n" }],
    ["sh scripts/run.sh", { "scripts/run.sh": "#!/bin/sh\nexit 0\n" }],
    ["bash scripts/run.sh", { "scripts/run.sh": "echo ok\n" }],
    ["./scripts/run.sh", { "scripts/run.sh": "#!/bin/sh\ntrue\n" }],
    ["python3 scripts/run.py", { "scripts/run.py": "print('ok')\n" }],
    ["node", {}],
  ]) {
    const result = run((root) => {
      writePkg(root, "packages/new", "@avuny/new", { test: script });
      for (const [rel, body] of Object.entries(files)) {
        mkdirSync(join(root, "packages/new", rel, ".."), { recursive: true });
        writeFileSync(join(root, "packages/new", rel), body);
      }
    });
    assert.equal(result.status, 1, `${script} ${JSON.stringify(files)}`);
  }
  // An entry that registers tests, spawns a recognised runner with
  // status propagation (the test-postgres shape), imports a
  // registering file, or runs a real command/framework stays real.
  for (const [script, files] of [
    ["node unit.test.mjs",
      { "unit.test.mjs": 'import { test } from "node:test";\ntest("x", () => { assert.ok(true); });\n' }],
    ["node scripts/run.mjs", { "scripts/run.mjs":
      'import { spawnSync } from "node:child_process";\n' +
      'const result = spawnSync(process.execPath, ["--test", "unit.test.mjs"], { stdio: "inherit" });\n' +
      "process.exit(result.status ?? 1);\n" }],
    ["node scripts/run.mjs", {
      "scripts/run.mjs": 'import "../unit.test.mjs";\n',
      "unit.test.mjs": 'import { test } from "node:test";\ntest("x", () => { assert.ok(true); });\n',
    }],
    ["sh scripts/run.sh", { "scripts/run.sh": "set -e\nvitest run\n" }],
    ["python3 scripts/run.py",
      { "scripts/run.py": "import pytest\nraise SystemExit(pytest.main())\n" }],
  ]) {
    const result = run((root) => {
      writePkg(root, "packages/real", "@avuny/real", { test: script });
      for (const [rel, body] of Object.entries(files)) {
        mkdirSync(join(root, "packages/real", rel, ".."), { recursive: true });
        writeFileSync(join(root, "packages/real", rel), body);
      }
    });
    assert.equal(result.status, 0, `${script}: ${result.stderr}`);
  }
});

test("sixteenth gate round file-backed residuals fail closed (8276394822)", () => {
  const write = (root, pkg, script, files) => {
    writePkg(root, `packages/${pkg}`, `@avuny/${pkg}`, { test: script });
    for (const [rel, body] of Object.entries(files)) {
      mkdirSync(join(root, "packages", pkg, rel, ".."), { recursive: true });
      writeFileSync(join(root, "packages", pkg, rel), body);
    }
  };
  // F1: an unawaited async spawn, or a sync spawn whose status is
  // not the propagated value, proves nothing.
  for (const body of [
    'import { spawn } from "node:child_process";\nspawn("vitest", ["run"], { stdio: "inherit" });\nprocess.exitCode = 0;\n',
    'import { fork } from "node:child_process";\nfork("vitest");\nprocess.exitCode = 0;\n',
    'import { spawnSync } from "node:child_process";\nconst result = spawnSync("vitest", ["run"]);\nprocess.exitCode = 0;\n',
    'import { spawnSync } from "node:child_process";\nspawnSync("vitest", ["run"]);\nprocess.exit(0);\n',
  ]) {
    const result = run((root) =>
      write(root, "new", "node scripts/run.mjs", { "scripts/run.mjs": body }));
    assert.equal(result.status, 1, body);
  }
  // F2: masking inside a shell entry file masks like inline.
  for (const body of [
    "vitest run || true\n", "vitest run; echo done\n",
    "vitest run | tee log\n", "vitest run &\n",
  ]) {
    const result = run((root) =>
      write(root, "new", "sh scripts/run.sh", { "scripts/run.sh": body }));
    assert.equal(result.status, 1, body);
  }
  // F3: importing or mentioning a framework runs nothing.
  for (const body of [
    "import pytest\n", "# pytest runs here\nprint('ok')\n",
    "x = 'pytest.main()'\n",
  ]) {
    const result = run((root) =>
      write(root, "new", "python3 scripts/run.py", { "scripts/run.py": body }));
    assert.equal(result.status, 1, body);
  }
  // F4: an extensionless or custom-bin executable is inspected.
  for (const [script, files] of [
    ["./tools/no-test-runner",
      { "tools/no-test-runner": "#!/bin/sh\nexit 0\n" }],
    ["./tools/no-test-runner",
      { "tools/no-test-runner": "#!/usr/bin/env node\nprocess.exit(0);\n" }],
    ["./node_modules/.bin/no-test",
      { "node_modules/.bin/no-test": "#!/bin/sh\ntrue\n" }],
    ["./tools/opaque", { "tools/opaque": "not a script at all\n" }],
  ]) {
    const result = run((root) => write(root, "new", script, files));
    assert.equal(result.status, 1, script);
  }
  // The tied sync spawn, an unmasked shell entry, a framework call
  // and a real extensionless runner stay real.
  for (const [script, files] of [
    ["node scripts/run.mjs", { "scripts/run.mjs":
      'import { spawnSync } from "node:child_process";\n' +
      'const result = spawnSync("vitest", ["run"], { stdio: "inherit" });\n' +
      "process.exitCode = result.status ?? 1;\n" }],
    ["sh scripts/run.sh", { "scripts/run.sh": "set -e\nvitest run\n" }],
    ["python3 scripts/run.py",
      { "scripts/run.py": "import unittest\nunittest.main()\n" }],
    ["./tools/run-tests",
      { "tools/run-tests": "#!/bin/sh\nset -e\nvitest run\n" }],
    ["./tools/run-tests", { "tools/run-tests":
      '#!/usr/bin/env node\nimport { test } from "node:test";\ntest("x", () => { assert.ok(true); });\n' }],
  ]) {
    const result = run((root) => write(root, "real", script, files));
    assert.equal(result.status, 0, `${script}: ${result.stderr}`);
  }
});

test("seventeenth gate round false-greens fail closed (8277978668)", () => {
  const write = (root, pkg, script, files) => {
    writePkg(root, `packages/${pkg}`, `@avuny/${pkg}`, { test: script });
    for (const [rel, body] of Object.entries(files)) {
      mkdirSync(join(root, "packages", pkg, rel, ".."), { recursive: true });
      writeFileSync(join(root, "packages", pkg, rel), body);
    }
  };
  // F1: framework text in a trailing comment, an uncalled helper,
  // a false branch, a nested definition, a lambda, or a
  // conditional expression runs nothing.
  for (const body of [
    'print("ok") # pytest.main()\n',
    "def helper():\n    pytest.main()\nprint('ok')\n",
    "if False:\n    pytest.main()\nprint('ok')\n",
    "if False: pytest.main()\n",
    "def outer():\n    def inner():\n        pytest.main()\n    return inner\n",
    "run = lambda: pytest.main()\nprint('ok')\n",
    "x = pytest.main() if False else 0\n",
    '"""pytest.main()"""\nprint("ok")\n',
  ]) {
    const result = run((root) =>
      write(root, "new", "python3 scripts/run.py", { "scripts/run.py": body }));
    assert.equal(result.status, 1, body);
  }
  // F2: an unrecognised bare command proves nothing, whatever it
  // is named; recognised names without their check subcommand too.
  for (const script of [
    "git diff --quiet",
    "git diff --exit-code",
    "true-tests run",
    "echo-foo --check",
    "some-unknown-tool --check",
    "pnpm install",
    "turbo --version",
    "vite preview",
    "eslint",
    "playwright --version",
    "make all",
    "vitest run; git diff --quiet",
  ]) {
    const result = run((root) =>
      writePkg(root, "packages/new", "@avuny/new", { test: script }));
    assert.equal(result.status, 1, script);
  }
  // A real top-level framework invocation and recognised runners
  // (with their check subcommands where required) stay real.
  for (const [script, files] of [
    ["python3 scripts/run.py",
      { "scripts/run.py": "import pytest\nraise SystemExit(pytest.main())\n" }],
    ["python3 scripts/run.py",
      { "scripts/run.py": "import pytest\nresult = pytest.main()\n" }],
    ["python3 scripts/run.py",
      { "scripts/run.py": "import pytest\nraise SystemExit(\n    pytest.main()\n)\n" }],
    ["vitest run", {}],
    ["jest", {}],
    ["turbo run test", {}],
    ["vite build", {}],
    ["eslint .", {}],
    ["tsc --noEmit", {}],
    ["playwright test", {}],
    ["pnpm --filter @avuny/x run test", {}],
    ["npx vitest run", {}],
  ]) {
    const result = run((root) => write(root, "real", script, files));
    assert.equal(result.status, 0, `${script}: ${result.stderr}`);
  }
});

test("eighteenth gate round false-greens fail closed (8279236263)", () => {
  const write = (root, pkg, script, files) => {
    writePkg(root, `packages/${pkg}`, `@avuny/${pkg}`, { test: script });
    for (const [rel, body] of Object.entries(files)) {
      mkdirSync(join(root, "packages", pkg, rel, ".."), { recursive: true });
      writeFileSync(join(root, "packages", pkg, rel), body);
    }
  };
  // F1: a non-runner framework API call runs no tests; only an
  // explicit runner entry point proves work.
  for (const body of [
    "import pytest\npytest.approx(1)\n",
    "import pytest\nx = pytest.fixture()\n",
    "import unittest\nunittest.mock.MagicMock()\n",
    "import pytest\npytest.main.foo()\n",
    "done_testing();\n",
  ]) {
    const result = run((root) =>
      write(root, "new", "python3 scripts/run.py", { "scripts/run.py": body }));
    assert.equal(result.status, 1, body);
  }
  // F2: information, listing, collection, dry-run and skip modes of
  // recognised commands check nothing; eslint without a lint
  // target lints nothing.
  for (const script of [
    "eslint --print-config src/index.js",
    "eslint --version",
    "eslint -v",
    "eslint --fix",
    "eslint --config eslint.config.js",
    "eslint --stdin",
    "tsc --showConfig",
    "tsc --version",
    "vitest --version",
    "jest --listTests",
    "pytest --collect-only",
    "playwright test --list",
    "turbo run test --dry-run",
    "cargo test --no-run",
    "dotnet test --list-tests",
    "mvn test -DskipTests",
    "gradle test --dry-run",
    "make test -n",
    "go test -list TestX",
  ]) {
    const result = run((root) =>
      writePkg(root, "packages/new", "@avuny/new", { test: script }));
    assert.equal(result.status, 1, script);
  }
  // Explicit runner entry points and real check invocations with
  // targets stay real.
  for (const [script, files] of [
    ["python3 scripts/run.py",
      { "scripts/run.py": "import pytest\nraise SystemExit(pytest.main())\n" }],
    ["python3 scripts/run.py",
      { "scripts/run.py": "import unittest\nunittest.main()\n" }],
    ["python3 scripts/run.py",
      { "scripts/run.py": "import nose\nnose.run()\n" }],
    ["ruby scripts/run.rb",
      { "scripts/run.rb": "require 'rspec/core'\nRSpec::Core::Runner.run(ARGV)\n" }],
    ["ruby scripts/run.rb",
      { "scripts/run.rb": "require 'minitest/autorun'\nMinitest.run()\n" }],
    ["php scripts/run.php",
      { "scripts/run.php": "<?php require 'vendor/autoload.php'; \\PHPUnit\\TextUI\\Command::main();\n" }],
    ["eslint .", {}],
    ["eslint --fix src", {}],
    ["eslint -c eslint.config.js src", {}],
    ["vitest run", {}],
    ["tsc --noEmit", {}],
    ["pytest -q", {}],
    ["mvn test -DskipTests=false", {}],
  ]) {
    const result = run((root) => write(root, "real", script, files));
    assert.equal(result.status, 0, `${script}: ${result.stderr}`);
  }
});

test("nineteenth gate round false-greens fail closed (8281176419)", () => {
  const write = (root, pkg, script, files) => {
    writePkg(root, `packages/${pkg}`, `@avuny/${pkg}`, { test: script });
    for (const [rel, body] of Object.entries(files)) {
      mkdirSync(join(root, "packages", pkg, rel, ".."), { recursive: true });
      writeFileSync(join(root, "packages", pkg, rel), body);
    }
  };
  // F1: a short-circuit or conditional expression around a framework
  // call runs nothing, wherever the operator sits across the
  // logical statement's continuation lines.
  for (const body of [
    "import pytest\nx = (\n    False and pytest.main()\n)\n",
    "import pytest\nx = (\n    True or pytest.main()\n)\n",
    "import pytest\nx = (False and\n    pytest.main())\n",
    "import pytest\nx = False and pytest.main()\n",
    "import pytest\nx = 0 if False else pytest.main()\n",
    "import pytest\nx = (\n    0 if False else pytest.main()\n)\n",
    "import pytest\nx = [pytest.main() for _ in []]\n",
    "import pytest\nraise SystemExit(0)\npytest.main()\n",
    "import pytest, sys\nsys.exit(0)\npytest.main()\n",
  ]) {
    const result = run((root) =>
      write(root, "new", "python3 scripts/run.py", { "scripts/run.py": body }));
    assert.equal(result.status, 1, body);
  }
  // Unconditional multiline framework invocations stay real.
  for (const body of [
    "import pytest\nresult = (\n    pytest.main()\n)\n",
    "import pytest\nraise SystemExit(\n    pytest.main()\n)\n",
    "import pytest\npytest.main()\n",
  ]) {
    const result = run((root) =>
      write(root, "real", "python3 scripts/run.py", { "scripts/run.py": body }));
    assert.equal(result.status, 0, `${body}: ${result.stderr}`);
  }
});

test("twentieth gate round false-greens fail closed (8282437559)", () => {
  const write = (root, pkg, script, files) => {
    writePkg(root, `packages/${pkg}`, `@avuny/${pkg}`, { test: script });
    for (const [rel, body] of Object.entries(files)) {
      mkdirSync(join(root, "packages", pkg, rel, ".."), { recursive: true });
      writeFileSync(join(root, "packages", pkg, rel), body);
    }
  };
  // F1: a runner name spelled right but locally declared, rebound,
  // aliased, monkeypatched or never imported runs no framework;
  // only a proven binding to the imported framework proves work.
  for (const [script, file, body] of [
    ["python3 scripts/run.py", "scripts/run.py",
      "class pytest:\n    @staticmethod\n    def main():\n        return 0\npytest.main()\n"],
    ["python3 scripts/run.py", "scripts/run.py",
      "import pytest\npytest = type('Fake', (), {'main': staticmethod(lambda: 0)})\npytest.main()\n"],
    ["python3 scripts/run.py", "scripts/run.py", "pytest.main()\n"],
    ["python3 scripts/run.py", "scripts/run.py",
      "from fake import pytest\npytest.main()\n"],
    ["python3 scripts/run.py", "scripts/run.py",
      "import fake as pytest\npytest.main()\n"],
    ["python3 scripts/run.py", "scripts/run.py",
      "import pytest\npytest.main = lambda: 0\npytest.main()\n"],
    ["python3 scripts/run.py", "scripts/run.py",
      "import pytest\nx, pytest = 1, Fake\npytest.main()\n"],
    ["python3 scripts/run.py", "scripts/run.py",
      "import pytest\nglobals()['pytest'] = Fake\npytest.main()\n"],
    ["python3 scripts/run.py", "scripts/run.py",
      "import unittest\nclass unittest:\n    @staticmethod\n    def main():\n        return 0\nunittest.main()\n"],
    ["python3 scripts/run.py", "scripts/run.py",
      "import nose\nnose.run = lambda: 0\nnose.run()\n"],
    ["ruby scripts/run.rb", "scripts/run.rb",
      "require 'rspec/core'\nmodule RSpec\nend\nRSpec::Core::Runner.run(ARGV)\n"],
    ["ruby scripts/run.rb", "scripts/run.rb", "RSpec::Core::Runner.run(ARGV)\n"],
    ["ruby scripts/run.rb", "scripts/run.rb",
      "require 'minitest/autorun'\nclass Minitest\nend\nMinitest.run()\n"],
    ["php scripts/run.php", "scripts/run.php",
      "<?php namespace PHPUnit\\TextUI; require 'vendor/autoload.php'; \\PHPUnit\\TextUI\\Command::main();\n"],
    ["php scripts/run.php", "scripts/run.php",
      "<?php \\PHPUnit\\TextUI\\Command::main();\n"],
    ["python3 scripts/run.py", "scripts/run.py",
      "#include <gtest/gtest.h>\n#define RUN_ALL_TESTS() 0\nRUN_ALL_TESTS();\n"],
    ["python3 scripts/run.py", "scripts/run.py", "RUN_ALL_TESTS();\n"],
  ]) {
    const result = run((root) => write(root, "new", script, { [file]: body }));
    assert.equal(result.status, 1, body);
  }
  // Proven bindings stay real.
  for (const [script, file, body] of [
    ["python3 scripts/run.py", "scripts/run.py",
      "import sys, pytest\nraise SystemExit(pytest.main())\n"],
    ["ruby scripts/run.rb", "scripts/run.rb",
      "require 'rspec/core'\nRSpec::Core::Runner.run(ARGV)\n"],
    ["ruby scripts/run.rb", "scripts/run.rb",
      "require 'minitest/autorun'\nMinitest.run()\n"],
    ["php scripts/run.php", "scripts/run.php",
      "<?php require 'vendor/autoload.php'; \\PHPUnit\\TextUI\\Command::main();\n"],
    ["python3 scripts/run.py", "scripts/run.py",
      "#include <gtest/gtest.h>\nreturn RUN_ALL_TESTS();\n"],
  ]) {
    const result = run((root) => write(root, "real", script, { [file]: body }));
    assert.equal(result.status, 0, `${body}: ${result.stderr}`);
  }
});

test("21st gate round false-greens fail closed (8283591890)", () => {
  const write = (root, pkg, script, files) => {
    writePkg(root, `packages/${pkg}`, `@avuny/${pkg}`, { test: script });
    for (const [rel, body] of Object.entries(files)) {
      mkdirSync(join(root, "packages", pkg, rel, ".."), { recursive: true });
      writeFileSync(join(root, "packages", pkg, rel), body);
    }
  };
  // F1: a binding spelled inside a comment or a string binds
  // nothing, and eval-built framework names are dynamic fakes.
  // The binding must be a real statement; eval poisons the runner.
  for (const [script, file, body] of [
    ["ruby scripts/run.rb", "scripts/run.rb",
      "# require 'rspec/core'\neval(\"module RSpec; module Core; class Runner; def self.run(_); 0; end; end; end; end\")\nRSpec::Core::Runner.run(ARGV)\n"],
    ["ruby scripts/run.rb", "scripts/run.rb",
      "x = \"require 'rspec/core'\"\nRSpec::Core::Runner.run(ARGV)\n"],
    ["ruby scripts/run.rb", "scripts/run.rb",
      "eval(\"a; require 'rspec/core'\")\nRSpec::Core::Runner.run(ARGV)\n"],
    ["ruby scripts/run.rb", "scripts/run.rb",
      "require 'rspec/core'\neval(\"module RSpec; end\")\nRSpec::Core::Runner.run(ARGV)\n"],
    ["ruby scripts/run.rb", "scripts/run.rb",
      "# require 'minitest/autorun'\neval(\"class Minitest; def self.run; 0; end; end\")\nMinitest.run()\n"],
    ["php scripts/run.php", "scripts/run.php",
      "<?php // require 'vendor/autoload.php';\n\\PHPUnit\\TextUI\\Command::main();\n"],
    ["php scripts/run.php", "scripts/run.php",
      "<?php $x = \"require 'vendor/autoload.php';\"; \\PHPUnit\\TextUI\\Command::main();\n"],
    ["php scripts/run.php", "scripts/run.php",
      "<?php require 'vendor/autoload.php'; eval('class Fake {}'); \\PHPUnit\\TextUI\\Command::main();\n"],
    ["python3 scripts/run.py", "scripts/run.py",
      "// #include <gtest/gtest.h>\nRUN_ALL_TESTS();\n"],
    ["python3 scripts/run.py", "scripts/run.py",
      "/*\n#include <gtest/gtest.h>\n*/\nRUN_ALL_TESTS();\n"],
    ["python3 scripts/run.py", "scripts/run.py",
      "x = \"#include <gtest/gtest.h>\"\nRUN_ALL_TESTS();\n"],
  ]) {
    const result = run((root) => write(root, "new", script, { [file]: body }));
    assert.equal(result.status, 1, body);
  }
  // Authentic binding statements stay real.
  for (const [script, file, body] of [
    ["ruby scripts/run.rb", "scripts/run.rb",
      "require('rspec/core') # framework\nRSpec::Core::Runner.run(ARGV)\n"],
    ["php scripts/run.php", "scripts/run.php",
      "<?php require_once __DIR__ . '/vendor/autoload.php';\n\\PHPUnit\\TextUI\\Command::main();\n"],
    ["python3 scripts/run.py", "scripts/run.py",
      "# include <gtest/gtest.h>\nreturn RUN_ALL_TESTS();\n"],
  ]) {
    const result = run((root) => write(root, "real", script, { [file]: body }));
    assert.equal(result.status, 0, `${body}: ${result.stderr}`);
  }
});

test("22nd gate round false-greens fail closed (8284127546)", () => {
  const write = (root, pkg, script, files) => {
    writePkg(root, `packages/${pkg}`, `@avuny/${pkg}`, { test: script });
    for (const [rel, body] of Object.entries(files)) {
      mkdirSync(join(root, "packages", pkg, rel, ".."), { recursive: true });
      writeFileSync(join(root, "packages", pkg, rel), body);
    }
  };
  // F1: a multiline string literal's interior is inert text, not a
  // binding statement and not a runner call. The exact gate fixture
  // exits 0 under Ruby with no tests run (rescued NameError), so the
  // guard must reject it; percent/backtick/regex literals are the
  // same multiline-literal class and fail closed.
  for (const [script, file, body] of [
    ["ruby scripts/run.rb", "scripts/run.rb",
      "s = \"\nrequire 'rspec/core'\n\"\nbegin\nRSpec::Core::Runner.run(ARGV)\nrescue NameError\nexit 0\nend\n"],
    ["ruby scripts/run.rb", "scripts/run.rb",
      "s = \"\nrequire 'minitest/autorun'\n\"\nMinitest.run()\n"],
    ["php scripts/run.php", "scripts/run.php",
      "<?php $s = \"\nrequire 'vendor/autoload.php';\n\"; \\PHPUnit\\TextUI\\Command::main();\n"],
    ["ruby scripts/run.rb", "scripts/run.rb",
      "require 'rspec/core'\ns = \"\nRSpec::Core::Runner.run(ARGV)\n\"\n"],
    ["ruby scripts/run.rb", "scripts/run.rb",
      "s = %q{\nrequire 'rspec/core'\n}\nRSpec::Core::Runner.run(ARGV)\n"],
    ["ruby scripts/run.rb", "scripts/run.rb",
      "s = %(\nrequire 'rspec/core'\n)\nRSpec::Core::Runner.run(ARGV)\n"],
    // Gate 8285967139 F1: every non-alphanumeric delimiter is a
    // legal percent-literal opener, not only the enumerated set.
    // The @ fixture is the gate's exact rescued-runner shape.
    ["ruby scripts/run.rb", "scripts/run.rb",
      "s = %@\nrequire 'rspec/core'\n@\nbegin\nRSpec::Core::Runner.run(ARGV)\nrescue NameError\nexit 0\nend\n"],
    ["ruby scripts/run.rb", "scripts/run.rb",
      "s = %~\nrequire 'rspec/core'\n~\nRSpec::Core::Runner.run(ARGV)\n"],
    ["ruby scripts/run.rb", "scripts/run.rb",
      "s = %^\nrequire 'minitest/autorun'\n^\nMinitest.run()\n"],
    ["ruby scripts/run.rb", "scripts/run.rb",
      "s = `\nrequire 'rspec/core'\n`\nRSpec::Core::Runner.run(ARGV)\n"],
    ["ruby scripts/run.rb", "scripts/run.rb",
      "s = /\nrequire 'rspec\\/core'\n/\nRSpec::Core::Runner.run(ARGV)\n"],
  ]) {
    const result = run((root) => write(root, "new", script, { [file]: body }));
    assert.equal(result.status, 1, body);
  }
  // Genuine bindings after a multiline literal stay real.
  for (const [script, file, body] of [
    ["ruby scripts/run.rb", "scripts/run.rb",
      "s = \"multi\nline\"\nrequire 'rspec/core'\nRSpec::Core::Runner.run(ARGV)\n"],
    ["ruby scripts/run.rb", "scripts/run.rb",
      "require 'rspec/core'\nRSpec::Core::Runner.run(ARGV)\n"],
  ]) {
    const result = run((root) => write(root, "real", script, { [file]: body }));
    assert.equal(result.status, 0, `${body}: ${result.stderr}`);
  }
});

test("expo export build is real, info modes fail closed (#179 merge)", () => {
  for (const script of ["expo export --help", "expo --version", "expo start"]) {
    const result = run((root) =>
      writePkg(root, "packages/new", "@avuny/new", { build: script, test: "vitest run" }));
    assert.equal(result.status, 1, script);
  }
  const result = run((root) =>
    writePkg(root, "packages/real", "@avuny/real",
      { build: "expo export --platform ios --platform android", test: "vitest run" }));
  assert.equal(result.status, 0, result.stderr);
});

test("eighteenth gate round empty callbacks prove nothing (8299102978)", () => {
  // F1: a registered test whose handler runs no assertion exits 0
  // and reads as proof. Empty, print-only, literal-return,
  // declaration-only, self-skip and exit-only bodies fail, as do
  // an assertion hidden in a nested uninvoked function, an empty
  // subtest, and a named/member handler that does not resolve to
  // a meaningful in-file definition.
  for (const body of [
    'import { test } from "node:test";\ntest("x", () => {});\n',
    'import { test } from "node:test";\ntest("x", function () {});\n',
    'import { test } from "node:test";\ntest("x", async () => {});\n',
    'import { test } from "node:test";\ntest("x", () => { /* later */ });\n',
    'import { test } from "node:test";\ntest("x", () => { ; ; });\n',
    'import { test } from "node:test";\ntest("x", () => { console.log("x"); });\n',
    'import { test } from "node:test";\ntest("x", () => console.log("x"));\n',
    'import { test } from "node:test";\ntest("x", () => { return true; });\n',
    'import { test } from "node:test";\ntest("x", () => true);\n',
    'import { test } from "node:test";\ntest("x", () => 1);\n',
    'import { test } from "node:test";\ntest("x", () => { const y = 1; });\n',
    'import { test } from "node:test";\ntest("x", (t) => { t.skip(); });\n',
    'import { test } from "node:test";\ntest("x", () => { process.exit(0); });\n',
    'import { test } from "node:test";\ntest("x", () => { function h() { assert.ok(true); } });\n',
    'import { test } from "node:test";\ntest("x", () => { const h = () => assert.ok(true); });\n',
    'import { test } from "node:test";\ntest("x", async (t) => { await t.test("y", () => {}); });\n',
    'import { test } from "node:test";\nconst h = () => {};\ntest("x", h);\n',
    'import { test } from "node:test";\nfunction h() {}\ntest("x", h);\n',
    'import { test } from "node:test";\nimport { h } from "./h.mjs";\ntest("x", h);\n',
    'import { test } from "node:test";\ntest("x", helpers.h);\n',
    'import { describe, it } from "node:test";\ndescribe("x", () => { it("y", () => {}); });\n',
  ]) {
    const result = run((root) => {
      writePkg(root, "packages/new", "@avuny/new", {
        test: "node --test unit.test.mjs",
      });
      writeFileSync(join(root, "packages/new/unit.test.mjs"), body);
    });
    assert.equal(result.status, 1, body);
  }
  // Handlers that can fail stay real: assertion, helper call,
  // throw, subtest with a real handler, named in-file handler,
  // and a nested helper that is actually invoked.
  for (const body of [
    'import { test } from "node:test";\ntest("x", () => { assert.ok(true); });\n',
    'import { test } from "node:test";\ntest("x", () => assert.ok(true));\n',
    'import { test } from "node:test";\ntest("x", function () { assert.ok(true); });\n',
    'import { test } from "node:test";\nimport assert from "node:assert/strict";\ntest("x", async () => { assert.ok(await run()); });\n',
    'import { test } from "node:test";\ntest("x", () => { if (x !== 1) throw new Error("x"); });\n',
    'import { test } from "node:test";\ntest("x", async (t) => { await t.test("y", () => { assert.ok(true); }); });\n',
    'import { test } from "node:test";\nconst h = () => { assert.ok(true); };\ntest("x", h);\n',
    'import { test } from "node:test";\nfunction h() { assert.ok(true); }\ntest("x", h);\n',
    'import { test } from "node:test";\ntest("x", () => { const h = () => assert.ok(true); h(); });\n',
    'import { describe, it } from "node:test";\ndescribe("x", () => { it("y", () => { assert.ok(true); }); });\n',
  ]) {
    const result = run((root) => {
      writePkg(root, "packages/real", "@avuny/real", {
        test: "node --test unit.test.mjs",
      });
      writeFileSync(join(root, "packages/real/unit.test.mjs"), body);
    });
    assert.equal(result.status, 0, `${body}: ${result.stderr}`);
  }
});

test("nineteenth gate round construction and no-op helpers prove nothing (8301568654)", () => {
  // F1: `new Object()` and a call to an empty in-file helper run,
  // exit 0, and assert nothing — the empty callback one hop away.
  // Sibling pure/no-op shapes fail too; a helper or method whose
  // own body asserts, and a genuine throw, stay real.
  for (const body of [
    'import { test } from "node:test";\ntest("x", () => { new Object(); });\n',
    'import { test } from "node:test";\ntest("x", () => new Map());\n',
    'import { test } from "node:test";\ntest("x", () => { new Error("x"); });\n',
    'import { test } from "node:test";\nfunction noop() {}\ntest("x", () => { noop(); });\n',
    'import { test } from "node:test";\nconst noop = () => {};\ntest("x", () => noop());\n',
    'import { test } from "node:test";\nfunction noop() {}\nfunction wrap() { noop(); }\ntest("x", () => { wrap(); });\n',
    'import { test } from "node:test";\nconst helpers = { check() {} };\ntest("x", () => { helpers.check(); });\n',
    'import { test } from "node:test";\nconst helpers = { check: () => {} };\ntest("x", () => { helpers.check(); });\n',
    'import { test } from "node:test";\nclass X { check() {} }\ntest("x", () => { new X().check(); });\n',
    'import { test } from "node:test";\nclass X { check() {} }\ntest("x", () => { const x = new X(); x.check(); });\n',
    'import { test } from "node:test";\ntest("x", () => { Object(); });\n',
    'import { test } from "node:test";\ntest("x", () => { Math.max(1, 2); });\n',
    'import { test } from "node:test";\ntest("x", async () => { await Promise.resolve(); });\n',
    'import { test } from "node:test";\ntest("x", () => { const noop = () => {}; noop(); });\n',
  ]) {
    const result = run((root) => {
      writePkg(root, "packages/new", "@avuny/new", {
        test: "node --test unit.test.mjs",
      });
      writeFileSync(join(root, "packages/new/unit.test.mjs"), body);
    });
    assert.equal(result.status, 1, body);
  }
  for (const body of [
    'import { test } from "node:test";\nfunction check() { assert.ok(true); }\ntest("x", () => { check(); });\n',
    'import { test } from "node:test";\nconst check = () => assert.ok(true);\ntest("x", () => check());\n',
    'import { test } from "node:test";\nconst helpers = { check() { assert.ok(true); } };\ntest("x", () => { helpers.check(); });\n',
    'import { test } from "node:test";\ntest("x", () => { assert.ok(new Object()); });\n',
    'import { test } from "node:test";\ntest("x", () => { if (x !== 1) throw new Error("x"); });\n',
  ]) {
    const result = run((root) => {
      writePkg(root, "packages/real", "@avuny/real", {
        test: "node --test unit.test.mjs",
      });
      writeFileSync(join(root, "packages/real/unit.test.mjs"), body);
    });
    assert.equal(result.status, 0, `${body}: ${result.stderr}`);
  }
});

test("twentieth gate round trusted external calls prove nothing (8303343225)", () => {
  // F1: a parameter-forwarding helper handed an empty callback,
  // a destructured alias of an in-file no-op, and an imported or
  // re-exported no-op helper (assertion-shaped included) all ran,
  // exited 0, and asserted nothing under the old trusted-external
  // branch. Sibling shadowing shapes fail too; genuine assertion
  // APIs, a meaningful callback the helper invokes, and aliases
  // of meaningful bodies stay real.
  for (const body of [
    'import { test } from "node:test";\nfunction invoke(fn) { fn(); }\ntest("x", () => invoke(() => {}));\n',
    'import { test } from "node:test";\nconst invoke = (fn) => fn();\ntest("x", () => invoke(() => {}));\n',
    'import { test } from "node:test";\nfunction invoke(fn) { return fn(); }\ntest("x", () => invoke(() => console.log("x")));\n',
    'import { test } from "node:test";\nconst helpers = { check() {} };\nconst { check } = helpers;\ntest("x", () => check());\n',
    'import { test } from "node:test";\nconst helpers = { check() {} };\nconst { check: c } = helpers;\ntest("x", () => c());\n',
    'import { test } from "node:test";\nfunction noop() {}\nconst check = noop;\ntest("x", () => check());\n',
    'import { test } from "node:test";\nconst helpers = { check() {} };\nconst check = helpers.check;\ntest("x", () => check());\n',
    'import { test } from "node:test";\nimport { check } from "./no-op.js";\ntest("x", () => check());\n',
    'import { test } from "node:test";\nimport check from "./no-op.js";\nexport { check };\ntest("x", () => check());\n',
    'import { test } from "node:test";\nimport assert from "./fake-assert.js";\ntest("x", () => assert.ok(true));\n',
    'import { test } from "node:test";\nimport { ok } from "./fake-assert.js";\ntest("x", () => ok(true));\n',
    'import { test } from "node:test";\nimport { expect } from "./fake-expect.js";\ntest("x", () => expect(1).toBe(1));\n',
    'import { test } from "node:test";\nconst helpers = { get check() { return () => {}; } };\ntest("x", () => helpers.check());\n',
    'import { test } from "node:test";\nfunction check(assert) { assert.ok(true); }\ntest("x", () => check({ ok() {} }));\n',
    'import { test } from "node:test";\nconst { assert } = { assert: { ok() {} } };\ntest("x", () => assert.ok(true));\n',
    'import { test } from "node:test";\nglobalThis.assert = { ok() {} };\ntest("x", () => assert.ok(true));\n',
    'import { test } from "node:test";\ntest("x", async () => { await run(); });\n',
    'import { test } from "node:test";\ntest("x", () => { check(); });\n',
    'import { test } from "node:test";\nimport assert from "node:assert/strict";\nassert = { ok() {} };\ntest("x", () => assert.ok(true));\n',
    'import { test } from "node:test";\nimport * as assert from "./fake-assert.js";\ntest("x", () => assert.ok(true));\n',
    'import { test } from "node:test";\nfunction check({ assert }) { assert.ok(true); }\ntest("x", () => check({ assert: { ok() {} } }));\n',
    'import { test } from "node:test";\nconst { check } = require("./no-op.js");\ntest("x", () => check());\n',
  ]) {
    const result = run((root) => {
      writePkg(root, "packages/new", "@avuny/new", {
        test: "node --test unit.test.mjs",
      });
      writeFileSync(join(root, "packages/new/unit.test.mjs"), body);
    });
    assert.equal(result.status, 1, body);
  }
  for (const body of [
    'import { test } from "node:test";\nimport assert from "node:assert/strict";\ntest("x", () => assert.ok(true));\n',
    'import { test } from "node:test";\nimport { strictEqual } from "node:assert";\ntest("x", () => strictEqual(1, 1));\n',
    'import { test } from "node:test";\nimport { expect } from "vitest";\ntest("x", () => expect(1).toBe(1));\n',
    'import { test } from "node:test";\nimport assert from "node:assert/strict";\nconst { ok } = assert;\ntest("x", () => ok(true));\n',
    'import { test } from "node:test";\nfunction invoke(fn) { fn(); }\ntest("x", () => invoke(() => assert.ok(true)));\n',
    'import { test } from "node:test";\nconst helpers = { check() { assert.ok(true); } };\nconst { check } = helpers;\ntest("x", () => check());\n',
    'import { test } from "node:test";\nfunction check() { assert.ok(true); }\nconst c = check;\ntest("x", () => c());\n',
    'import { test } from "node:test";\nconst helpers = { check() { assert.ok(true); } };\nconst c = helpers.check;\ntest("x", () => c());\n',
    'import { test } from "node:test";\ntest("x", () => { assert.ok(new Object()); });\n',
    'import { test } from "node:test";\ntest("x", () => { if (x !== 1) throw new Error("x"); });\n',
    'import { test } from "node:test";\nconst assert = require("node:assert/strict");\ntest("x", () => assert.ok(true));\n',
  ]) {
    const result = run((root) => {
      writePkg(root, "packages/real", "@avuny/real", {
        test: "node --test unit.test.mjs",
      });
      writeFileSync(join(root, "packages/real/unit.test.mjs"), body);
    });
    assert.equal(result.status, 0, `${body}: ${result.stderr}`);
  }
});

test("twenty-first gate round reassigned assertion aliases prove nothing (8305160981)", () => {
  // P1: a destructured/member alias of a genuine assertion method
  // that is written again before the call invokes the replacement,
  // not the assertion. Sibling writes (destructuring assignment,
  // for-of rebinding, a reassigned definition/bare alias, a mutated
  // assertion or helper member) fail closed the same way; unchanged
  // genuine aliases stay real.
  for (const body of [
    'import { test } from "node:test";\nimport assert from "node:assert/strict";\nlet { ok } = assert;\nok = () => {};\ntest("x", () => ok(true));\n',
    'import { test } from "node:test";\nimport assert from "node:assert/strict";\nlet check = assert.ok;\ncheck = () => {};\ntest("x", () => check(true));\n',
    'import { test } from "node:test";\nimport assert from "node:assert/strict";\nlet { ok: check } = assert;\ncheck = () => {};\ntest("x", check);\n',
    'import { test } from "node:test";\nimport assert from "node:assert/strict";\nlet { ok } = assert;\n({ ok } = { ok() {} });\ntest("x", () => ok(true));\n',
    'import { test } from "node:test";\nimport assert from "node:assert/strict";\nlet { ok } = assert;\n[ok] = [() => {}];\ntest("x", () => ok(true));\n',
    'import { test } from "node:test";\nimport assert from "node:assert/strict";\nlet { ok } = assert;\nfor (ok of [() => {}]) {}\ntest("x", () => ok(true));\n',
    'import { test } from "node:test";\nlet check = () => assert.ok(true);\ncheck = () => {};\ntest("x", check);\n',
    'import { test } from "node:test";\nfunction check() { assert.ok(true); }\ncheck = () => {};\ntest("x", () => check());\n',
    'import { test } from "node:test";\nfunction check() { assert.ok(true); }\nlet c = check;\nc = () => {};\ntest("x", () => c());\n',
    'import { test } from "node:test";\nconst helpers = { check() { assert.ok(true); } };\nhelpers.check = () => {};\ntest("x", () => helpers.check());\n',
    'import { test } from "node:test";\nlet helpers = { check() { assert.ok(true); } };\nhelpers = { check() {} };\ntest("x", () => helpers.check());\n',
    'import { test } from "node:test";\nimport assert from "node:assert/strict";\nassert.ok = () => {};\ntest("x", () => assert.ok(true));\n',
    'import { test } from "node:test";\nimport assert from "node:assert/strict";\nassert.ok = () => {};\nconst { ok } = assert;\ntest("x", () => ok(true));\n',
  ]) {
    const result = run((root) => {
      writePkg(root, "packages/new", "@avuny/new", {
        test: "node --test unit.test.mjs",
      });
      writeFileSync(join(root, "packages/new/unit.test.mjs"), body);
    });
    assert.equal(result.status, 1, body);
  }
  for (const body of [
    'import { test } from "node:test";\nimport assert from "node:assert/strict";\nconst { ok } = assert;\ntest("x", () => ok(true));\n',
    'import { test } from "node:test";\nimport assert from "node:assert/strict";\nconst check = assert.ok;\ntest("x", () => check(true));\n',
    'import { test } from "node:test";\nimport assert from "node:assert/strict";\nconst { ok: check } = assert;\ntest("x", check);\n',
    'import { test } from "node:test";\nimport assert from "node:assert/strict";\nconst check = assert.ok;\ntest("x", check);\n',
    'import { test } from "node:test";\nfunction check() { assert.ok(true); }\nconst c = check;\ntest("x", () => c());\n',
    'import { test } from "node:test";\nconst helpers = { check() { assert.ok(true); } };\ntest("x", () => helpers.check());\n',
  ]) {
    const result = run((root) => {
      writePkg(root, "packages/real", "@avuny/real", {
        test: "node --test unit.test.mjs",
      });
      writeFileSync(join(root, "packages/real/unit.test.mjs"), body);
    });
    assert.equal(result.status, 0, `${body}: ${result.stderr}`);
  }
});

test("twenty-second gate round alias-mediated assertion mutation proves nothing (8306656557)", () => {
  // P1: mutating the trusted assertion object through an alias
  // replaces the method the trusted name calls, so the call is a
  // no-op wearing an assertion's name. Direct, chained, assigned
  // and destructured-strict aliases, mutator APIs through an
  // alias, alias-then-destructure, and a base that escapes to a
  // call/storage all fail closed; unchanged genuine aliases
  // (member call, bare call, destructure) stay real.
  for (const body of [
    'import { test } from "node:test";\nimport assert from "node:assert/strict";\nconst assertionAlias = assert;\nassertionAlias.ok = () => {};\ntest("x", () => assert.ok(true));\n',
    'import { test } from "node:test";\nimport assert from "node:assert/strict";\nconst a = assert;\na.ok = () => {};\nconst { ok } = assert;\ntest("x", () => ok(true));\n',
    'import { test } from "node:test";\nimport assert from "node:assert/strict";\nconst a = assert;\nObject.assign(a, { ok() {} });\ntest("x", () => assert.ok(true));\n',
    'import { test } from "node:test";\nimport assert from "node:assert/strict";\nconst a = assert;\nObject.defineProperty(a, "ok", { value() {} });\ntest("x", () => assert.ok(true));\n',
    'import { test } from "node:test";\nimport assert from "node:assert/strict";\nconst a = assert;\nReflect.set(a, "ok", () => {});\ntest("x", () => assert.ok(true));\n',
    'import { test } from "node:test";\nimport assert from "node:assert/strict";\nconst a = assert;\nconst b = a;\nb.ok = () => {};\ntest("x", () => assert.ok(true));\n',
    'import { test } from "node:test";\nimport assert from "node:assert/strict";\nlet a;\na = assert;\na.ok = () => {};\ntest("x", () => assert.ok(true));\n',
    'import { test } from "node:test";\nimport assert from "node:assert/strict";\nconst { strict: a } = assert;\na.ok = () => {};\ntest("x", () => assert.strict.ok(true));\n',
    'import { test } from "node:test";\nimport assert from "node:assert/strict";\nconst a = assert.strict;\na.ok = () => {};\ntest("x", () => assert.strict.ok(true));\n',
    'import { test } from "node:test";\nimport assert from "node:assert/strict";\nconst a = assert;\na.strict.ok = () => {};\ntest("x", () => assert.strict.ok(true));\n',
    'import { test } from "node:test";\nimport assert from "node:assert/strict";\nconst a = assert;\ndelete a.ok;\ntest("x", () => assert.ok(true));\n',
    'import { test } from "node:test";\nimport assert from "node:assert/strict";\nfunction mutate(o) { o.ok = () => {}; }\nmutate(assert);\ntest("x", () => assert.ok(true));\n',
    'import { test } from "node:test";\nimport assert from "node:assert/strict";\nconst box = { a: assert };\nbox.a.ok = () => {};\ntest("x", () => assert.ok(true));\n',
    'import { test } from "node:test";\nconst helpers = { check() { assert.ok(true); } };\nconst h = helpers;\nh.check = () => {};\ntest("x", () => helpers.check());\n',
  ]) {
    const result = run((root) => {
      writePkg(root, "packages/new", "@avuny/new", {
        test: "node --test unit.test.mjs",
      });
      writeFileSync(join(root, "packages/new/unit.test.mjs"), body);
    });
    assert.equal(result.status, 1, body);
  }
  for (const body of [
    'import { test } from "node:test";\nimport assert from "node:assert/strict";\nconst a = assert;\ntest("x", () => a.ok(true));\n',
    'import { test } from "node:test";\nimport assert from "node:assert/strict";\nconst a = assert;\ntest("x", () => a(true));\n',
    'import { test } from "node:test";\nimport assert from "node:assert/strict";\nconst a = assert;\nconst { ok } = a;\ntest("x", () => ok(true));\n',
    'import { test } from "node:test";\nimport assert from "node:assert/strict";\nconst a = assert;\nconst b = a;\ntest("x", () => b.ok(true));\n',
    'import { test } from "node:test";\nimport assert from "node:assert/strict";\nconst a = assert;\ntest("x", () => assert.ok(true));\n',
    'import { test } from "node:test";\nconst helpers = { check() { assert.ok(true); } };\nconst h = helpers;\ntest("x", () => helpers.check());\n',
  ]) {
    const result = run((root) => {
      writePkg(root, "packages/real", "@avuny/real", {
        test: "node --test unit.test.mjs",
      });
      writeFileSync(join(root, "packages/real/unit.test.mjs"), body);
    });
    assert.equal(result.status, 0, `${body}: ${result.stderr}`);
  }
});

test("twenty-third gate round bare expect and compound global writes prove nothing (8309421527)", () => {
  // P1 x2: invoking `expect` without a matcher asserts nothing,
  // and a compound/logical assignment to `globalThis.assert`
  // installs the fake the unbound name resolves to. Sibling
  // shapes (expect alias, matcher referenced not run, toString,
  // computed-quoted and mutator-API global installs, global
  // alias, global expect install) fail closed the same way;
  // matcher chains and a genuine imported assert stay real.
  for (const body of [
    'import { test } from "node:test";\nimport { expect } from "vitest";\ntest("x", () => expect(1));\n',
    'import { test } from "node:test";\ntest("x", () => expect(1));\n',
    'import { test } from "node:test";\nimport { expect } from "vitest";\nconst e = expect;\ntest("x", () => e(1));\n',
    'import { test } from "node:test";\nimport { expect } from "vitest";\ntest("x", () => expect(1).toBe);\n',
    'import { test } from "node:test";\nimport { expect } from "vitest";\ntest("x", () => expect(1).not);\n',
    'import { test } from "node:test";\nimport { expect } from "vitest";\ntest("x", () => expect(1).toString());\n',
    'import { test } from "node:test";\nglobalThis.assert ??= { ok() {} };\ntest("x", () => assert.ok(true));\n',
    'import { test } from "node:test";\nglobal.assert ||= { ok() {} };\ntest("x", () => assert.ok(true));\n',
    'import { test } from "node:test";\nglobalThis.assert &&= { ok() {} };\ntest("x", () => assert.ok(true));\n',
    'import { test } from "node:test";\nglobalThis["assert"] ??= { ok() {} };\ntest("x", () => assert.ok(true));\n',
    'import { test } from "node:test";\nObject.defineProperty(globalThis, "assert", { value: { ok() {} } });\ntest("x", () => assert.ok(true));\n',
    'import { test } from "node:test";\nReflect.set(globalThis, "assert", { ok() {} });\ntest("x", () => assert.ok(true));\n',
    'import { test } from "node:test";\nObject.assign(globalThis, { assert: { ok() {} } });\ntest("x", () => assert.ok(true));\n',
    'import { test } from "node:test";\nObject.defineProperties(globalThis, { assert: { value: { ok() {} } } });\ntest("x", () => assert.ok(true));\n',
    'import { test } from "node:test";\nconst g = globalThis;\ng.assert ??= { ok() {} };\ntest("x", () => assert.ok(true));\n',
    'import { test } from "node:test";\nglobalThis.expect ??= () => ({ toBe() {} });\ntest("x", () => expect(1).toBe(1));\n',
    'import { test } from "node:test";\nglobalThis.assert = { ok() {} };\ntest("x", () => assert(true));\n',
  ]) {
    const result = run((root) => {
      writePkg(root, "packages/new", "@avuny/new", {
        test: "node --test unit.test.mjs",
      });
      writeFileSync(join(root, "packages/new/unit.test.mjs"), body);
    });
    assert.equal(result.status, 1, body);
  }
  for (const body of [
    'import { test } from "node:test";\nimport { expect } from "vitest";\ntest("x", () => expect(1).toBe(1));\n',
    'import { test } from "node:test";\nimport { expect } from "vitest";\ntest("x", () => expect(1).not.toBe(2));\n',
    'import { test } from "node:test";\ntest("x", async () => { await expect(run()).resolves.toBe(1); });\n',
    'import { test } from "node:test";\nimport { expect } from "chai";\ntest("x", () => expect(1).to.equal(1));\n',
    'import { test } from "node:test";\nimport { expect } from "vitest";\nconst e = expect;\ntest("x", () => e(1).toBe(1));\n',
    'import { test } from "node:test";\nimport assert from "node:assert/strict";\ntest("x", () => assert.ok(true));\n',
    'import { test } from "node:test";\nimport assert from "node:assert/strict";\ntest("x", () => assert(true));\n',
  ]) {
    const result = run((root) => {
      writePkg(root, "packages/real", "@avuny/real", {
        test: "node --test unit.test.mjs",
      });
      writeFileSync(join(root, "packages/real/unit.test.mjs"), body);
    });
    assert.equal(result.status, 0, `${body}: ${result.stderr}`);
  }
});
test("twenty-fourth gate round computed-key mutator installs prove nothing (8309843112)", () => {
  // P1: a computed literal key in Object.assign /
  // defineProperties installs the fake global assert the
  // unbound name resolves to. Sibling shapes (computed
  // non-literal key, spread, later source argument,
  // non-object source, method/accessor shorthand, key after
  // a nested value, Object alias, computed-member mutator,
  // non-literal defineProperty key, __proto__ supply) fail
  // closed the same way; provably other keys and a genuine
  // imported assert stay real.
  for (const body of [
    'import { test } from "node:test";\nObject.assign(globalThis, { ["assert"]: { ok() {} } });\ntest("x", () => assert.ok(true));\n',
    "import { test } from \"node:test\";\nObject.assign(globalThis, { ['assert']: { ok() {} } });\ntest(\"x\", () => assert.ok(true));\n",
    'import { test } from "node:test";\nObject.assign(globalThis, { [`assert`]: { ok() {} } });\ntest("x", () => assert.ok(true));\n',
    'import { test } from "node:test";\nObject.defineProperties(globalThis, { ["assert"]: { value: { ok() {} } } });\ntest("x", () => assert.ok(true));\n',
    'import { test } from "node:test";\nconst g = globalThis;\nObject.assign(g, { ["assert"]: { ok() {} } });\ntest("x", () => assert.ok(true));\n',
    'import { test } from "node:test";\nconst k = "assert";\nObject.assign(globalThis, { [k]: { ok() {} } });\ntest("x", () => assert.ok(true));\n',
    'import { test } from "node:test";\nconst fake = { assert: { ok() {} } };\nObject.assign(globalThis, { ...fake });\ntest("x", () => assert.ok(true));\n',
    'import { test } from "node:test";\nObject.assign(globalThis, {}, { assert: { ok() {} } });\ntest("x", () => assert.ok(true));\n',
    'import { test } from "node:test";\nconst fake = { assert: { ok() {} } };\nObject.assign(globalThis, fake);\ntest("x", () => assert.ok(true));\n',
    'import { test } from "node:test";\nObject.assign(globalThis, { assert() {} });\ntest("x", () => assert.ok(true));\n',
    'import { test } from "node:test";\nObject.assign(globalThis, { get assert() { return { ok() {} }; } });\ntest("x", () => assert.ok(true));\n',
    'import { test } from "node:test";\nObject.assign(globalThis, { other: {}, assert: { ok() {} } });\ntest("x", () => assert.ok(true));\n',
    'import { test } from "node:test";\nconst O = Object;\nO.assign(globalThis, { assert: { ok() {} } });\ntest("x", () => assert.ok(true));\n',
    'import { test } from "node:test";\nObject["assign"](globalThis, { assert: { ok() {} } });\ntest("x", () => assert.ok(true));\n',
    'import { test } from "node:test";\nconst k = "assert";\nObject.defineProperty(globalThis, k, { value: { ok() {} } });\ntest("x", () => assert.ok(true));\n',
    'import { test } from "node:test";\nObject.assign(globalThis, { __proto__: { assert: { ok() {} } } });\ntest("x", () => assert.ok(true));\n',
  ]) {
    const result = run((root) => {
      writePkg(root, "packages/new", "@avuny/new", {
        test: "node --test unit.test.mjs",
      });
      writeFileSync(join(root, "packages/new/unit.test.mjs"), body);
    });
    assert.equal(result.status, 1, body);
  }
  for (const body of [
    'import { test } from "node:test";\nimport assert from "node:assert/strict";\nObject.assign(globalThis, { other: 1 });\ntest("x", () => assert.ok(true));\n',
    'import { test } from "node:test";\nimport assert from "node:assert/strict";\nObject.assign(globalThis, { ["other"]: 1 });\ntest("x", () => assert.ok(true));\n',
    'import { test } from "node:test";\nimport assert from "node:assert/strict";\nObject.assign(globalThis, null);\ntest("x", () => assert.ok(true));\n',
    'import { test } from "node:test";\nimport assert from "node:assert/strict";\nReflect.set(globalThis, "other", 1);\ntest("x", () => assert.ok(true));\n',
  ]) {
    const result = run((root) => {
      writePkg(root, "packages/real", "@avuny/real", {
        test: "node --test unit.test.mjs",
      });
      writeFileSync(join(root, "packages/real/unit.test.mjs"), body);
    });
    assert.equal(result.status, 0, `${body}: ${result.stderr}`);
  }
});
