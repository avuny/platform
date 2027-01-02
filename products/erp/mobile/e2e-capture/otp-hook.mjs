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
// The reader defaults to the one fixed path the e2e-server writes,
// products/erp/web/.e2e/outbox.jsonl (the server ignores an inherited
// MESSAGE_OUTBOX_FILE; khni, platform #420 comment 8309182237). An explicit
// value here only moves where this hook reads, which is why the harness can
// point it at a fixture.
const outboxFile =
  process.env.MESSAGE_OUTBOX_FILE ??
  join(here, "..", "..", "web", ".e2e", "outbox.jsonl");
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
    // ran", "wrong recipient" and "wrong purpose". The whole failure
    // line is kept short and front-loaded: the runner cuts hook
    // stderr at 300 chars and the check annotation truncates again,
    // so the deciding facts must land in the first ~200 chars (the
    // log-tail version at 5459445 truncated mid-JSON and named
    // nothing).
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
      .slice(-4)
      .join(",");
    // Server liveness from the seed pid file.
    let serverNote = "server=?";
    try {
      const pid = Number(
        await readFile(join(here, ".state", "e2e-server.pid"), "utf8"),
      );
      try {
        process.kill(pid, 0);
        serverNote = "server=alive";
      } catch {
        serverNote = "server=DEAD";
      }
    } catch {
      // pid file missing: seed never ran or state was wiped.
    }
    // Request-log summary, parsed not tailed: how many send-otp
    // requests the server actually saw, their statuses, and the last
    // delivery error if one was logged. This separates "app request
    // never arrived" from "arrived, delivery threw" (the route
    // voids the challenge and logs OTP delivery failed).
    let sendNote = "send-otp=?";
    let deliveryErr = "none";
    try {
      const log = await readFile(join(here, ".state", "e2e-server.log"), "utf8");
      const statuses = [];
      for (const line of log.split("\n")) {
        let entry;
        try {
          entry = JSON.parse(line);
        } catch {
          continue;
        }
        const path = entry.path ?? entry.url ?? "";
        if (entry.method === "POST" && String(path).includes("/auth/send-otp")) {
          statuses.push(entry.status ?? entry.statusCode ?? "?");
        }
        if (String(entry.msg ?? "").includes("OTP delivery failed")) {
          deliveryErr = String(entry.err ?? entry.error ?? "logged")
            .replace(/[0-9]{4,}/g, "<digits>")
            .slice(0, 80);
        }
      }
      sendNote = `send-otp=[${statuses.join(",")}]`;
    } catch {
      sendNote = "send-otp=nolog";
    }
    // Failure-time self-probe: POST send-otp from the host right now
    // and watch for its outbox row. Seed probes passed at 5459445
    // yet every cell hook saw an empty census, so delivery must be
    // re-proven at cell time, not seed time: probe=202+row with an
    // empty census means delivery works and the app's own request
    // is the missing leg; probe=202+norow means delivery decayed
    // after seed. The probe code is never printed; its row stays in
    // the outbox (census names it, matching is by exact recipient).
    let probeNote = "probe=skipped";
    if (process.env.CAPTURE_OTP_PROBE !== "0") {
      const origin = process.env.CAPTURE_API_ORIGIN ?? "http://127.0.0.1:4100";
      const probeEmail = `capture-hook-probe-${cellName}@example.test`;
      try {
        const response = await fetch(`${origin}/auth/send-otp`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-client-platform": "mobile",
          },
          body: JSON.stringify({ identifier: probeEmail }),
          signal: AbortSignal.timeout(10_000),
        });
        let row = false;
        const probeDeadline = Date.now() + 10_000;
        while (Date.now() < probeDeadline && !row) {
          try {
            row = (await readFile(outboxFile, "utf8")).includes(probeEmail);
          } catch {
            row = false;
          }
          if (!row) await new Promise((resolve) => setTimeout(resolve, 250));
        }
        probeNote = `probe=${response.status}+${row ? "row" : "norow"}`;
      } catch (error) {
        probeNote = `probe=err:${String(error?.cause?.code ?? error?.name ?? "fetch").slice(0, 40)}`;
      }
    }
    console.error(
      `otp-hook: no SIGN_UP code for ${email}; outbox census: ${census || "empty"}; ${probeNote}; ${sendNote}; deliveryErr=${deliveryErr}; ${serverNote}; failing the cell rather than capturing the email step only`,
    );
    process.exit(1);
  }
  await new Promise((resolve) => setTimeout(resolve, 250));
}
