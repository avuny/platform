// OTP handoff hook for the #447 capture journey (Slice B).
//
// The harness phase boundary (Slice A) runs this between the email
// phase and the completion phase of each cell. It reads the capture
// outbox the e2e-server's capture sender appends to (see
// capture-backend.sh) and prints exactly one line to stdout:
//
//   CAPTURE_OTP_CODE=<code>
//
// which the harness passes as Maestro env to the next phase. The code
// is never written to stderr, a log, or an artifact; failure messages
// name the cell email and the outbox path only. A missing code is a
// hard failure (exit 1), so a cell can never silently degrade to the
// email-step-only capture set PR #440 shipped.
//
// The cell email is deterministic — capture-<CELL_NAME>@example.test,
// the address the phase-1 flow types — because the backend leg
// recreates its throwaway database on every run, so the address is
// always fresh. CELL_NAME is set by the harness for every cell.
//
// Outbox location: MESSAGE_OUTBOX_FILE when set, else the .state/
// directory beside this file, where capture-backend.sh puts it.
// .state/ is gitignored and outside the uploaded artifact directory.
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const outboxFile =
  process.env.MESSAGE_OUTBOX_FILE ?? join(here, ".state", "outbox.jsonl");
const cellName = process.env.CELL_NAME;
const timeoutMs = Number(process.env.CAPTURE_OTP_TIMEOUT_MS ?? 30_000);

if (!cellName) {
  console.error("otp-hook: CELL_NAME is not set; the harness sets it per cell");
  process.exit(1);
}
const email = `capture-${cellName}@example.test`;

const deadline = Date.now() + timeoutMs;
for (;;) {
  let raw = "";
  try {
    raw = await readFile(outboxFile, "utf8");
  } catch {
    raw = "";
  }
  const matches = raw
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return null;
      }
    })
    .filter(
      (entry) =>
        entry !== null &&
        entry.kind === "otp" &&
        entry.to === email &&
        entry.purpose === "SIGN_UP" &&
        typeof entry.code === "string" &&
        /^[0-9]{6}$/.test(entry.code),
    );
  const newest = matches.at(-1);
  if (newest) {
    process.stdout.write(`CAPTURE_OTP_CODE=${newest.code}\n`);
    process.exit(0);
  }
  if (Date.now() >= deadline) {
    // Census, never codes: what the outbox actually held (kind /
    // purpose / recipient) is the difference between "delivery never
    // ran", "wrong recipient" and "wrong purpose", and the artifact
    // log is not always readable where the check annotation is.
    const census = raw
      .split("\n")
      .filter(Boolean)
      .map((line) => {
        try {
          const entry = JSON.parse(line);
          return `${entry.kind ?? "?"}:${entry.purpose ?? "?"}:${entry.to ?? "?"}`;
        } catch {
          return "unparseable";
        }
      })
      .slice(-8)
      .join(",");
    // Server liveness + last log line, digits masked: distinguishes
    // "server died after seed" and "delivery error logged" from
    // "request never arrived", without ever printing a code (the
    // capture sender never logs codes; masking is belt-and-braces).
    let serverNote = "server pid unknown";
    try {
      const pid = Number(
        await readFile(join(here, ".state", "e2e-server.pid"), "utf8"),
      );
      try {
        process.kill(pid, 0);
        serverNote = `server pid ${pid} alive`;
      } catch {
        serverNote = `server pid ${pid} NOT alive`;
      }
    } catch {
      // pid file missing: seed never ran or state was wiped.
    }
    let logTail = "";
    try {
      const log = await readFile(join(here, ".state", "e2e-server.log"), "utf8");
      // Last two lines, each bounded: joining then slicing from the
      // start let the long listening line crowd out the line that
      // actually names the failure (run at c0e90d9).
      logTail = log
        .trim()
        .split("\n")
        .slice(-2)
        .map((line) => line.replace(/[0-9]{4,}/g, "<digits>").slice(-160))
        .join(" / ");
    } catch {
      logTail = "no server log";
    }
    console.error(
      `otp-hook: no SIGN_UP code for ${email} in ${outboxFile} within ${timeoutMs}ms (outbox census: ${census || "empty"}; ${serverNote}; server log tail: ${logTail}); failing the cell rather than capturing the email step only`,
    );
    process.exit(1);
  }
  await new Promise((resolve) => setTimeout(resolve, 250));
}
