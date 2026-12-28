import { mkdtempSync, readFileSync, writeFileSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { coldStartLines, measureColdStart, recordColdStart } from "./cold-start.js";

/**
 * A fake device: `am start -W` always reports the same first frame, and the
 * hierarchy carries the asserted text only after `delayPolls` dumps. That is
 * the distinction the two numbers exist for - a hydration that gets slower
 * moves the second number and leaves the first one alone.
 */
const fakeAdb = (delayPolls: number): { adb: string; dir: string } => {
  const dir = mkdtempSync(join(tmpdir(), "cold-start-"));
  const adb = join(dir, "adb");
  writeFileSync(
    adb,
    `#!/bin/sh
counter_file="${dir}/polls"
case "$*" in
  *"am start"*) echo "TotalTime: 120" ;;
  *"uiautomator dump"*) : ;;
  *"cat /sdcard/ui-cold-start.xml"*)
    polls=0
    [ -f "$counter_file" ] && polls=$(cat "$counter_file")
    polls=$((polls + 1))
    echo "$polls" > "$counter_file"
    if [ "$polls" -gt ${delayPolls} ]; then
      echo '<hierarchy><node text="Sign in" /></hierarchy>'
    else
      echo '<hierarchy></hierarchy>'
    fi
    ;;
  *) : ;;
esac
`,
  );
  chmodSync(adb, 0o755);
  return { adb, dir };
};

const measure = (delayPolls: number, timeoutMs = 60_000) => {
  const { adb } = fakeAdb(delayPolls);
  return measureColdStart({
    adb, packageName: "com.example.app", text: "Sign in", pollMs: 0, timeoutMs,
  });
};

describe("cold start is measured twice", () => {
  it("records the first frame and the moment the sign-in text appears", () => {
    const measured = measure(1);
    expect(measured.firstFrameMs).toBe(120);
    expect(measured.signInMs).not.toBeNull();
  });

  it("moves the sign-in number when hydration gets slower, and not the first frame", () => {
    // The whole point: a hydration delay that would blow the 60s ceiling
    // shows up in the second number and leaves the first exactly where it
    // was. A single TotalTime would record a healthy number for a cell that
    // never reached its screen.
    const fast = measure(1);
    const slow = measure(40);
    expect(fast.firstFrameMs).toBe(120);
    expect(slow.firstFrameMs).toBe(120);
    expect(slow.signInMs ?? 0).toBeGreaterThan(fast.signInMs ?? 0);
  });

  it("reports an unmeasured sign-in when the text never appears", () => {
    const measured = measure(100_000, 50);
    expect(measured.signInMs).toBeNull();
    expect(measured.firstFrameMs).toBe(120);
  });

  it("labels both lines so neither reads as the other", () => {
    const lines = coldStartLines("en-light", { firstFrameMs: 120, signInMs: 900 });
    expect(lines[0]).toContain("first frame");
    expect(lines[1]).toContain("sign-in text on device");
  });

  it("returns false and still writes the lines when unmeasured", () => {
    const dir = mkdtempSync(join(tmpdir(), "cold-start-"));
    const device = join(dir, "device.txt");
    writeFileSync(device, "");
    const measured = recordColdStart(device, "en-light", { firstFrameMs: 120, signInMs: null });
    expect(measured).toBe(false);
    expect(readFileSync(device, "utf8")).toContain("en-light sign-in text on device");
  });
});
