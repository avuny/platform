// Proof for otp-hook.mjs (#447 Slice B), run with plain node:
//   node --test products/erp/mobile/e2e-capture/otp-hook.test.mjs
// It is not part of the mobile vitest suite (src/** only); it pins
// the hook contract the harness phase boundary depends on: one
// KEY=VALUE line on stdout, the newest matching code, and a hard
// failure — never a silent empty value — when no code arrives.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const hook = join(dirname(fileURLToPath(import.meta.url)), "otp-hook.mjs");

async function runHook(env) {
  try {
    const { stdout, stderr } = await execFileAsync("node", [hook], {
      env: { ...process.env, ...env },
    });
    return { code: 0, stdout, stderr };
  } catch (error) {
    return { code: error.code, stdout: error.stdout, stderr: error.stderr };
  }
}

async function outboxWith(lines) {
  const dir = await mkdtemp(join(tmpdir(), "otp-hook-"));
  const file = join(dir, "outbox.jsonl");
  await writeFile(file, lines.map((line) => JSON.stringify(line)).join("\n") + "\n");
  return file;
}

test("prints the newest SIGN_UP code for the cell email as KEY=VALUE", async () => {
  const file = await outboxWith([
    { kind: "otp", to: "capture-en-light@example.test", purpose: "SIGN_UP", code: "111111" },
    { kind: "otp", to: "capture-ar-dark@example.test", purpose: "SIGN_UP", code: "222222" },
    { kind: "otp", to: "capture-en-light@example.test", purpose: "FORGET_PASSWORD", code: "333333" },
    { kind: "otp", to: "capture-en-light@example.test", purpose: "SIGN_UP", code: "444444" },
  ]);
  const result = await runHook({ CELL_NAME: "en-light", MESSAGE_OUTBOX_FILE: file });
  assert.equal(result.code, 0);
  assert.equal(result.stdout, "CAPTURE_OTP_CODE=444444\n");
  assert.equal(result.stderr, "");
});

test("fails hard, naming no code, when no code arrives for the cell", async () => {
  const file = await outboxWith([
    { kind: "otp", to: "capture-ar-dark@example.test", purpose: "SIGN_UP", code: "222222" },
  ]);
  const result = await runHook({
    CELL_NAME: "en-light",
    MESSAGE_OUTBOX_FILE: file,
    CAPTURE_OTP_TIMEOUT_MS: "300",
  });
  assert.equal(result.code, 1);
  assert.equal(result.stdout, "");
  assert.match(result.stderr, /no SIGN_UP code for capture-en-light@example\.test/);
  assert.doesNotMatch(result.stderr, /222222/);
  assert.match(result.stderr, /outbox census: otp:SIGN_UP:capture-ar-dark@example\.test/);
});

test("fails hard when CELL_NAME is missing", async () => {
  const result = await runHook({ CELL_NAME: "", MESSAGE_OUTBOX_FILE: "/nonexistent/outbox.jsonl" });
  assert.equal(result.code, 1);
  assert.match(result.stderr, /CELL_NAME is not set/);
});
