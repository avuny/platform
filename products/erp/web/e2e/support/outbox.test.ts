// Fixture pin for the capture-sink entry shape (issue #83): the
// sink records the auth purpose enum verbatim (SIGN_UP), so the
// waitForOtp default must match that, not the "/sign-up" route.
// CI cannot run the gated persisted tier yet; this runs ungated.
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it, vi } from "vitest";

async function loadWaitForOtp(lines: unknown[]) {
  const dir = await mkdtemp(join(tmpdir(), "erp-web-outbox-"));
  const file = join(dir, "outbox.jsonl");
  await writeFile(
    file,
    lines.map((line) => JSON.stringify(line)).join("\n") + "\n",
  );
  process.env.MESSAGE_OUTBOX_FILE = file;
  vi.resetModules();
  const { waitForOtp } = await import("./outbox.js");
  return waitForOtp;
}

describe("waitForOtp outbox shape", () => {
  it("matches a SIGN_UP capture-sink entry by default", async () => {
    const waitForOtp = await loadWaitForOtp([
      {
        kind: "otp",
        to: "person@example.com",
        purpose: "SIGN_UP",
        code: "123456",
      },
    ]);
    await expect(waitForOtp("person@example.com")).resolves.toBe("123456");
  });

  it("does not match the route-name purpose", async () => {
    const waitForOtp = await loadWaitForOtp([
      {
        kind: "otp",
        to: "person@example.com",
        purpose: "sign-up",
        code: "123456",
      },
    ]);
    await expect(
      waitForOtp("person@example.com", undefined, 200),
    ).rejects.toThrow(/no OTP/);
  });
});
