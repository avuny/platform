// Capture-sink OTP reader for the persisted tier (issue #83),
// books waitForOtp shape: the API under test appends one JSON line
// per message to MESSAGE_OUTBOX_FILE instead of delivering it.
import { readFile } from "node:fs/promises";

import { outboxFile } from "./env.js";

type OutboxEntry = {
  kind?: string;
  to?: string;
  purpose?: string;
  code?: string;
};

export async function waitForOtp(
  identifier: string,
  purpose = "sign-up",
  timeoutMs = 10_000,
): Promise<string> {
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
          return JSON.parse(line) as OutboxEntry;
        } catch {
          return null;
        }
      })
      .filter(
        (entry): entry is OutboxEntry =>
          entry !== null &&
          entry.kind === "otp" &&
          entry.to === identifier &&
          entry.purpose === purpose &&
          typeof entry.code === "string",
      );
    const newest = matches.at(-1);
    if (newest?.code) return newest.code;
    if (Date.now() >= deadline) {
      throw new Error(
        `no OTP for ${identifier} (${purpose}) in ${outboxFile} within ${timeoutMs}ms`,
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
}
