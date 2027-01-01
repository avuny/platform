import { mkdtempSync, readFileSync, writeFileSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  coldStartLines,
  coldStartTextFor,
  measureColdStart,
  readUnmeasuredCells,
  recordColdStart,
  runColdStart,
} from "./cold-start.js";
import { renderIndex } from "./artifacts.js";
import { parseCaptureConfig } from "./config.js";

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
echo "$*" >> "${dir}/calls"
case "$*" in
  *"resolve-activity"*) echo "com.example.app/.MainActivity" ;;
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

describe("an unmeasured launch reaches the index warning", () => {
  const config = parseCaptureConfig({
    app: "@avuny/example-mobile",
    appDir: "products/example/mobile",
    packageName: "com.example.app",
    apkPath: "products/example/mobile/app-release.apk",
    build: [],
    prebuild: [],
    coldStartText: "Sign in",
    cells: [
      { name: "en-light", locale: "en", scheme: "light", flow: "e/en-light.yaml", expect: ["Sign in"] },
      { name: "en-dark", locale: "en", scheme: "dark", flow: "e/en-dark.yaml", expect: ["Sign in"] },
      { name: "ar-light", locale: "ar", scheme: "light", flow: "e/ar-light.yaml", expect: ["تسجيل الدخول"] },
      { name: "ar-dark", locale: "ar", scheme: "dark", flow: "e/ar-dark.yaml", expect: ["تسجيل الدخول"] },
    ],
  });

  it("records the cell in the shared file, and the index warns about it", () => {
    // The whole wiring, end to end without a device: a launch where the text
    // never appears must land in the shared file and produce the index
    // warning. The previous version compared the command's entire output to
    // the word "unmeasured", which could never match, so the warning could
    // never fire in the case it was written for.
    const dir = mkdtempSync(join(tmpdir(), "cold-start-"));
    const device = join(dir, "device.txt");
    const unmeasuredFile = join(dir, "unmeasured-cells.txt");
    writeFileSync(device, "");

    const { adb } = fakeAdb(100_000);
    const measurement = measureColdStart({
      adb, packageName: "com.example.app", text: "Sign in", pollMs: 0, timeoutMs: 50,
    });
    const measured = recordColdStart(device, "ar-light", measurement, unmeasuredFile);
    expect(measured).toBe(false);

    const unmeasured = readUnmeasuredCells(unmeasuredFile);
    expect(unmeasured).toEqual(["ar-light"]);

    const markdown = renderIndex(
      config,
      [{ cell: config.cells.find((c) => c.name === "ar-light")!, files: ["x.png"] }],
      { unmeasuredColdStart: unmeasured },
    );
    expect(markdown).toContain("**Cold start not measured for: ar-light.**");
  });

  it("measures the config's cleared-launch text, not an Arabic cell's expect string", () => {
    // After pm clear the app comes up in its default locale, so the Arabic
    // cells' own expect strings are not on that screen: polling for them
    // would run the full timeout and record a number that describes nothing.
    const arabic = config.cells.find((c) => c.name === "ar-light")!;
    expect(arabic.expect[0]).toBe("تسجيل الدخول");
    expect(coldStartTextFor(config)).toBe("Sign in");
    expect(coldStartTextFor(config, "Override")).toBe("Override");
  });
});

describe("a measurement that cannot run still reaches the index", () => {
  it("writes the cell to the unmeasured file before throwing", () => {
    // The case the || true used to swallow: a config with no coldStartText,
    // where the command cannot measure at all. The cell must land in the
    // shared file so the index warns, rather than vanishing into a log.
    const dir = mkdtempSync(join(tmpdir(), "cold-start-"));
    const device = join(dir, "device.txt");
    const unmeasuredFile = join(dir, "unmeasured-cells.txt");
    writeFileSync(device, "");
    const { adb } = fakeAdb(0);
    const config = parseCaptureConfig({
      app: "@avuny/example-mobile",
      appDir: "products/example/mobile",
      packageName: "com.example.app",
      apkPath: "products/example/mobile/app-release.apk",
      build: [],
      prebuild: [],
      cells: [
        { name: "en-light", locale: "en", scheme: "light", flow: "e/en-light.yaml", expect: ["Sign in"] },
        { name: "en-dark", locale: "en", scheme: "dark", flow: "e/en-dark.yaml", expect: ["Sign in"] },
        { name: "ar-light", locale: "ar", scheme: "light", flow: "e/ar-light.yaml", expect: ["تسجيل الدخول"] },
        { name: "ar-dark", locale: "ar", scheme: "dark", flow: "e/ar-dark.yaml", expect: ["تسجيل الدخول"] },
      ],
    });

    expect(() =>
      runColdStart({ config, cell: "en-light", deviceFile: device, unmeasuredFile, adb, pollMs: 0 }),
    ).toThrow(/coldStartText/);

    expect(readUnmeasuredCells(unmeasuredFile)).toEqual(["en-light"]);
    expect(readFileSync(device, "utf8")).toContain("en-light measurement failed");
  });
});

describe("a hung adb call costs one cell, not the run", () => {
  // Run 52275981768 sat in silence for 24 minutes with a 0-byte
  // cold-start.log: spawnSync had no budget, so one blocked adb call held the
  // whole job until it was cancelled. A measurement that hangs explains
  // nothing, which is the same silence the launch-output cure was about.
  const adbThatHangsOn = (pattern: string): string => {
    const dir = mkdtempSync(join(tmpdir(), "cold-start-"));
    const adb = join(dir, "adb");
    writeFileSync(
      adb,
      `#!/bin/sh
echo "$*" >> "${dir}/calls"
case "$*" in
  *"${pattern}"*) exec sleep 30 ;;
  *"resolve-activity"*) echo "com.example.app/.MainActivity" ;;
  *"am start"*) echo "TotalTime: 120" ;;
  *"cat /sdcard/ui-cold-start.xml"*) echo '<hierarchy><node text="Sign in" /></hierarchy>' ;;
  *) : ;;
esac
`,
    );
    chmodSync(adb, 0o755);
    return adb;
  };

  it("names the command that hung instead of blocking the run", () => {
    const startedAt = Date.now();
    const measurement = measureColdStart({
      adb: adbThatHangsOn("pm clear"),
      packageName: "com.example.app",
      text: "Sign in",
      pollMs: 0,
      timeoutMs: 30_000,
      adbCallTimeoutMs: 100,
    });
    // The measurement's own budget is 30s; the call budget is what stops it.
    expect(Date.now() - startedAt).toBeLessThan(5_000);
    expect(measurement.firstFrameMs).toBeNull();
    expect(measurement.signInMs).toBeNull();
    expect(measurement.hangReason).toBe(
      "adb timed out after 100 ms: shell pm clear com.example.app",
    );
  });

  it("lands the hung cell in the unmeasured file with the reason in the device record", () => {
    const dir = mkdtempSync(join(tmpdir(), "cold-start-"));
    const device = join(dir, "device.txt");
    const unmeasured = join(dir, "unmeasured-cells.txt");
    writeFileSync(device, "");
    const measurement = measureColdStart({
      adb: adbThatHangsOn("pm clear"),
      packageName: "com.example.app",
      text: "Sign in",
      pollMs: 0,
      adbCallTimeoutMs: 100,
    });
    recordColdStart(device, "en-light", measurement, unmeasured);
    expect(readFileSync(device, "utf8")).toContain(
      "cold-start en-light measurement hung: adb timed out after 100 ms: shell pm clear com.example.app",
    );
    expect(readUnmeasuredCells(unmeasured)).toEqual(["en-light"]);
  });

  it("keeps the first frame it already measured when a later poll hangs", () => {
    // A hang in the hierarchy poll must not discard a real TotalTime: the
    // number that was measured is still true, and the cell is unmeasured for
    // the second number only.
    const measurement = measureColdStart({
      adb: adbThatHangsOn("uiautomator dump"),
      packageName: "com.example.app",
      text: "Sign in",
      pollMs: 0,
      adbCallTimeoutMs: 100,
    });
    expect(measurement.firstFrameMs).toBe(120);
    expect(measurement.signInMs).toBeNull();
    expect(measurement.hangReason).toContain("uiautomator dump");
  });
});

describe("a launch that does not report explains itself", () => {
  const adbThatFailsToLaunch = (): string => {
    const dir = mkdtempSync(join(tmpdir(), "cold-start-"));
    const adb = join(dir, "adb");
    writeFileSync(
      adb,
      `#!/bin/sh
case "$*" in
  *"resolve-activity"*) echo "com.example.app/.MainActivity" ;;
  *"am start"*) echo "Error: Activity not started, unable to resolve Intent" >&2 ;;
  *"cat /sdcard/ui-cold-start.xml"*) echo '<hierarchy></hierarchy>' ;;
  *) : ;;
esac
`,
    );
    chmodSync(adb, 0o755);
    return adb;
  };

  it("puts the device's own words in the device record", () => {
    // The capture run at 4c4f526 recorded eight unmeasured numbers and no
    // reason, because adb's stderr was discarded. A null has to explain
    // itself or the next reader spends the same hour.
    const dir = mkdtempSync(join(tmpdir(), "cold-start-"));
    const device = join(dir, "device.txt");
    writeFileSync(device, "");
    const measurement = measureColdStart({
      adb: adbThatFailsToLaunch(),
      packageName: "com.example.app",
      text: "Sign in",
      pollMs: 0,
      timeoutMs: 20,
    });
    expect(measurement.firstFrameMs).toBeNull();
    const lines = coldStartLines("en-light", measurement);
    expect(lines.join("\n")).toContain("launch said: Error: Activity not started");
  });

  it("resolves the launch component and still measures through it", () => {
    const { adb } = fakeAdb(0);
    const measurement = measureColdStart({
      adb, packageName: "com.example.app", text: "Sign in", pollMs: 0, timeoutMs: 200,
    });
    expect(measurement.firstFrameMs).toBe(120);
    expect(measurement.signInMs).not.toBeNull();
  });
});

describe("the launch shape is asserted, not assumed", () => {
  it("starts the resolved component with -n", () => {
    // The fake answers TotalTime for any command containing "am start", so a
    // case that only checks the number passes whichever shape the code uses.
    // This one reads the arguments the fake was called with, so dropping the
    // -n branch - and falling back to the implicit intent that reported no
    // TotalTime on the runner - fails here.
    const { adb, dir } = fakeAdb(0);
    measureColdStart({ adb, packageName: "com.example.app", text: "Sign in", pollMs: 0 });
    const start = readFileSync(join(dir, "calls"), "utf8")
      .split("\n")
      .find((line) => line.includes("am start"));
    expect(start).toBeDefined();
    expect(start).toContain("-n com.example.app/.MainActivity");
    expect(start).not.toContain("android.intent.action.MAIN");
    // And the app the measurement started is stopped again: leaving it
    // running made the next cell launch into a blank screen (run 52271637250).
    const stop = readFileSync(join(dir, "calls"), "utf8")
      .split("\n")
      .find((line) => line.includes("am force-stop"));
    expect(stop).toContain("am force-stop com.example.app");
  });

  it("takes the component out of a noisy --brief answer", () => {
    // `cmd package resolve-activity --brief` is not guaranteed to answer with
    // the component alone; the parse has to pick the right line.
    const dir = mkdtempSync(join(tmpdir(), "cold-start-"));
    const adb = join(dir, "adb");
    writeFileSync(
      adb,
      `#!/bin/sh
echo "$*" >> "${dir}/calls"
case "$*" in
  *"resolve-activity"*) printf 'priority=0 preferredOrder=0\ncom.example.app/.Launcher\n' ;;
  *"am start"*) echo "TotalTime: 240" ;;
  *"cat /sdcard/ui-cold-start.xml"*) echo '<hierarchy><node text="Sign in" /></hierarchy>' ;;
  *) : ;;
esac
`,
    );
    chmodSync(adb, 0o755);
    const measurement = measureColdStart({
      adb, packageName: "com.example.app", text: "Sign in", pollMs: 0, timeoutMs: 200,
    });
    expect(measurement.firstFrameMs).toBe(240);
    const start = readFileSync(join(dir, "calls"), "utf8")
      .split("\n")
      .find((line) => line.includes("am start"));
    expect(start).toContain("-n com.example.app/.Launcher");
  });
});
