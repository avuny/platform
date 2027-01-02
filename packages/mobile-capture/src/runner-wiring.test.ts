import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { phaseLine } from "./config.js";

// The runner is a shell script and the validator is a CLI command. Unit tests
// of `flowProblems` prove the rule; they do not prove the runner ever calls it.
// These tests execute the real script with a recording stand-in for the CLI and
// assert the calls it makes, so deleting the `verify-flows` call turns them red.

const here = dirname(fileURLToPath(import.meta.url));
const script = resolve(here, "../scripts/run-capture.sh");
const repoRoot = resolve(here, "../../..");

function writeFakeCli(dir: string, failOn?: string): string {
  const log = join(dir, "calls.log");
  const body = `import { appendFileSync, writeFileSync } from "node:fs";
const args = process.argv.slice(2);
appendFileSync(${JSON.stringify(log)}, args.join(" ") + "\\n");
if (args[0] === ${JSON.stringify(failOn ?? "")}) {
  process.stderr.write("fake cli: refusing " + args[0] + "\\n");
  process.exit(1);
}
process.stdout.write("ok\\n");
`;
  const path = join(dir, "fake-cli.mjs");
  writeFileSync(path, body);
  return path;
}

function run(dir: string, cli: string): { status: number; log: string[] } {
  const calls = join(dir, "calls.log");
  writeFileSync(calls, "");
  let status = 0;
  try {
    execFileSync("bash", [script], {
      cwd: dir,
      env: {
        ...process.env,
        GITHUB_WORKSPACE: dir,
        CAPTURE_CONFIG: join(dir, "capture.config.json"),
        CAPTURE_ARTIFACTS: join(dir, "artifacts"),
        CAPTURE_CLI: cli,
        CAPTURE_VALIDATE_ONLY: "1",
      },
      stdio: "pipe",
    });
  } catch (error) {
    status = (error as { status?: number }).status ?? 1;
  }
  const log = existsSync(calls)
    ? readFileSync(calls, "utf8").split("\n").filter(Boolean)
    : [];
  return { status, log };
}

function fixture(): string {
  const dir = mkdtempSync(join(tmpdir(), "capture-wiring-"));
  writeFileSync(
    join(dir, "capture.config.json"),
    JSON.stringify({
      app: "@avuny/example-mobile",
      appDir: repoRoot,
      packageName: "com.example.app",
      apkPath: "example.apk",
      build: [],
      prebuild: [],
      cells: [
        { name: "en-light", locale: "en", scheme: "light", flow: "a.yaml", expect: ["Sign in"] },
      ],
    }),
  );
  return dir;
}

describe("run-capture.sh wiring", () => {
  it("validates the config and verifies the flows before anything expensive", () => {
    const dir = fixture();
    const { status, log } = run(dir, writeFakeCli(dir));
    expect(status).toBe(0);
    expect(log).toEqual([
      `validate --config ${join(dir, "capture.config.json")}`,
      `verify-flows --config ${join(dir, "capture.config.json")}`,
    ]);
  });

  it("stops before the build when the flow verification fails", () => {
    const dir = fixture();
    const { status, log } = run(dir, writeFakeCli(dir, "verify-flows"));
    expect(status).not.toBe(0);
    expect(log).toEqual([
      `validate --config ${join(dir, "capture.config.json")}`,
      `verify-flows --config ${join(dir, "capture.config.json")}`,
    ]);
  });
});

describe("phase lines", () => {
  it("survive the runner's IFS tab read, hookless phase included", () => {
    // The runner reads each CLI phase line with `IFS=$'\t' read`.
    // Tab is IFS whitespace, so an empty hook field collapses and the
    // hookless first phase is silently skipped — the #447 failure at
    // every head to 0db0a3e. Parse the real phaseLine output with the
    // real bash read, sentinel mapping included, and assert both
    // phases land in the right variables.
    const lines = [
      phaseLine({ flow: "e2e-capture/en-light.yaml" }),
      phaseLine({ hook: "node hook.mjs", flow: "e2e-capture/en-light-complete.yaml" }),
    ].join("\n");
    const out = execFileSync(
      "bash",
      [
        "-c",
        `while IFS=$'\\t' read -r hook flow; do
           [ "$hook" = "-" ] && hook=""
           printf 'hook=[%s] flow=[%s]\\n' "$hook" "$flow"
         done`,
      ],
      { input: `${lines}\n`, encoding: "utf8" },
    );
    expect(out.trim().split("\n")).toEqual([
      "hook=[] flow=[e2e-capture/en-light.yaml]",
      "hook=[node hook.mjs] flow=[e2e-capture/en-light-complete.yaml]",
    ]);
  });
});

describe("artifact freshness", () => {
  it("refuses a non-empty artifact directory so a retry cannot reuse old screenshots", () => {
    const dir = fixture();
    const cli = writeFakeCli(dir);
    const first = run(dir, cli);
    expect(first.status).toBe(0);

    writeFileSync(join(dir, "artifacts", "en-light.png"), "stale screenshot");
    const second = run(dir, cli);
    expect(second.status).not.toBe(0);
    // It refuses before validating anything, so the CLI was never called.
    expect(second.log).toEqual([]);
  });
});
