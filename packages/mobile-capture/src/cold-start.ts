// Cold start, measured twice.
//
// `am start -W` reports TotalTime, which ends at the first frame. The app's
// root index renders null until it has read SecureStore, so that first frame
// is an empty root - not the sign-in screen the capture cells wait for. A
// hydration regression from three seconds to forty would leave TotalTime
// exactly where it was, which makes a single number worse than none: it looks
// like a guard.
//
// So both are recorded, labelled: time to first frame, and time until the
// text the cell asserts is actually on the device. The pair tells a reader
// whether a slow cell is slow to start or slow to hydrate.
//
// Observed on the capture runner (run 52265035357, ubuntu-latest, API 34,
// x86_64): `am start -W -a MAIN -c LAUNCHER -p <package>` reported no
// TotalTime at all, on every cell, with adb's stderr discarded at the time so
// the reason was lost. The launch is now resolved explicitly through
// `cmd package resolve-activity --brief` and started with `-n`, and whatever
// the device says about the launch goes into device.txt when the number is
// missing. If that still yields no TotalTime on this image, the line in
// device.txt is the record of it - and the next app adopting this package
// should read that line before assuming its own app is at fault.

import { spawnSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import type { CaptureConfig } from "./config.js";

export interface ColdStartOptions {
  /** adb binary, injectable so a test can drive a fake device. */
  readonly adb: string;
  readonly packageName: string;
  /** The text the cell asserts before it captures; empty skips the poll. */
  readonly text: string;
  readonly timeoutMs?: number;
  /** Poll interval; a fake device sets 0 to run without sleeping. */
  readonly pollMs?: number;
  /** Budget for one adb call, so a blocked device costs a cell and not the run. */
  readonly adbCallTimeoutMs?: number;
}

export interface ColdStartMeasurement {
  readonly firstFrameMs: number | null;
  readonly signInMs: number | null;
  /** What the device said when it was launched, so a null can explain itself. */
  readonly launchOutput?: string;
  /** Set when an adb call was killed for exceeding its budget, naming it. */
  readonly hangReason?: string;
}

/** Default budget for a single adb invocation. */
export const ADB_CALL_TIMEOUT_MS = 30_000;

/**
 * Run adb and keep stdout AND stderr. The stderr is the point: the first run
 * of this measurement produced no TotalTime on the CI image, and with stderr
 * discarded the artifact could not say why. A measurement that cannot report
 * its own failure is the same silence in a different place.
 */
const run = (
  adb: string,
  args: readonly string[],
  timeoutMs: number,
): { output: string; reason?: string } => {
  // The budget is per call, not per measurement. spawnSync with no timeout
  // blocked a whole capture run in silence: the job sat for 24 minutes with a
  // 0-byte cold-start.log until it was cancelled (run 52275981768), because
  // the measurement's own timeout only bounded the poll loop between calls.
  const result = spawnSync(adb, [...args], {
    encoding: "utf8",
    timeout: timeoutMs,
    killSignal: "SIGKILL",
  });
  const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
  const code = (result.error as NodeJS.ErrnoException | undefined)?.code;
  if (code === "ETIMEDOUT") {
    return { output, reason: `adb timed out after ${timeoutMs} ms: ${args.join(" ")}` };
  }
  return { output };
};

/**
 * The launch component, resolved explicitly. `am start -W` needs an activity
 * it can name to report timings; an implicit MAIN/LAUNCHER intent with -p was
 * the shape that produced no TotalTime on the capture runner.
 */
const resolveComponent = (
  call: (args: readonly string[]) => string,
  packageName: string,
): string | undefined => {
  const out = call(["shell", "cmd", "package", "resolve-activity", "--brief", packageName]);
  return out
    .split("\n")
    .map((entry) => entry.trim())
    .filter((entry) => entry.startsWith(`${packageName}/`))
    .pop();
};

const sleep = (ms: number): void => {
  if (ms > 0) spawnSync("sleep", [String(ms / 1000)]);
};

/**
 * Clear the app's data, launch it the way a cell does, and measure both the
 * first frame and the moment the asserted text appears.
 */
export const measureColdStart = (options: ColdStartOptions): ColdStartMeasurement => {
  const timeoutMs = options.timeoutMs ?? 60_000;
  const pollMs = options.pollMs ?? 500;
  const adbCallTimeoutMs = options.adbCallTimeoutMs ?? ADB_CALL_TIMEOUT_MS;

  // The first call that exceeds its budget names itself and ends the
  // measurement: a hung device produces a null with a reason, not silence.
  let hangReason: string | undefined;
  const call = (args: readonly string[]): string => {
    const result = run(options.adb, args, adbCallTimeoutMs);
    if (result.reason !== undefined && hangReason === undefined) hangReason = result.reason;
    return result.output;
  };
  // Bounded like every other call, so the cleanup cannot become a second hang.
  const stopApp = (): void => {
    run(options.adb, ["shell", "am", "force-stop", options.packageName], adbCallTimeoutMs);
  };

  call(["shell", "pm", "clear", options.packageName]);
  if (hangReason !== undefined) {
    stopApp();
    return { firstFrameMs: null, signInMs: null, hangReason };
  }
  const component = resolveComponent(call, options.packageName);
  const startedAt = Date.now();
  const started = call(
    component === undefined
      ? [
          "shell", "am", "start", "-W",
          "-a", "android.intent.action.MAIN",
          "-c", "android.intent.category.LAUNCHER",
          "-p", options.packageName,
        ]
      : ["shell", "am", "start", "-W", "-n", component],
  );
  if (hangReason !== undefined) {
    stopApp();
    return { firstFrameMs: null, signInMs: null, hangReason };
  }
  const total = /TotalTime:\s*(\d+)/.exec(started);
  const firstFrameMs = total ? Number(total[1]) : null;
  const launchOutput = started.replace(/\s+/g, " ").trim().slice(0, 240);

  let signInMs: number | null = null;
  while (options.text.length > 0 && hangReason === undefined) {
    if (Date.now() - startedAt > timeoutMs) break;
    call(["shell", "uiautomator", "dump", "/sdcard/ui-cold-start.xml"]);
    if (hangReason !== undefined) break;
    const dump = call(["shell", "cat", "/sdcard/ui-cold-start.xml"]);
    if (hangReason !== undefined) break;
    if (dump.includes(options.text)) {
      signInMs = Date.now() - startedAt;
      break;
    }
    sleep(pollMs);
  }
  // Stop what was started. The measurement launches the app outside the
  // flow; leaving it running made the next cell's launch see a blank screen
  // (run 52271637250: en-dark and ar-dark failed at their first assertion
  // with an empty hierarchy right after a measurement).
  stopApp();
  return hangReason === undefined
    ? { firstFrameMs, signInMs, launchOutput }
    : { firstFrameMs, signInMs, launchOutput, hangReason };
};

/** The two lines a reader sees, labelled so neither is read as the other. */
export const coldStartLines = (cell: string, m: ColdStartMeasurement): string[] => {
  const lines = [
    `cold-start ${cell} first frame (am start -W TotalTime): ${m.firstFrameMs ?? "unmeasured"} ms`,
    `cold-start ${cell} sign-in text on device (from launch, cleared data): ${
      m.signInMs ?? "unmeasured"
    } ms`,
  ];
  if (m.firstFrameMs === null && m.launchOutput !== undefined && m.launchOutput.length > 0) {
    lines.push(`cold-start ${cell} launch said: ${m.launchOutput}`);
  }
  if (m.hangReason !== undefined) {
    lines.push(`cold-start ${cell} measurement hung: ${m.hangReason}`);
  }
  return lines;
};

/** File the runner and the index share: one unmeasured cell name per line. */
export const UNMEASURED_CELLS_FILE = "unmeasured-cells.txt";

/**
 * Append the measurement to the device record, and record an unmeasured cell
 * in the shared file. The file is the point: the index reads it directly, so
 * no shell string comparison sits between an unmeasured launch and the
 * warning that exists to surface it - a comparison of the whole output
 * against the word "unmeasured" could never match, and the warning could
 * never fire in the case it was written for.
 */
export const recordColdStart = (
  deviceFile: string,
  cell: string,
  measurement: ColdStartMeasurement,
  unmeasuredFile?: string,
): boolean => {
  appendFileSync(deviceFile, coldStartLines(cell, measurement).join("\n") + "\n", "utf8");
  if (measurement.signInMs === null && unmeasuredFile !== undefined) {
    appendFileSync(unmeasuredFile, `${cell}\n`, "utf8");
  }
  return measurement.signInMs !== null;
};

/** Read the shared unmeasured list; an absent file means nothing was unmeasured. */
export const readUnmeasuredCells = (unmeasuredFile: string): string[] => {
  try {
    return readFileSync(unmeasuredFile, "utf8")
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
  } catch {
    return [];
  }
};

/**
 * The text a cleared launch is measured to. It comes from the config, not
 * from a cell's own expect entry: after pm clear the app launches in its
 * default locale, so the Arabic cells' expect strings are not on that screen
 * and polling for them would time out by construction.
 */
export const coldStartTextFor = (config: CaptureConfig, override?: string): string =>
  override ?? config.coldStartText ?? "";

/** Record a measurement that could not run at all - the same silence, one layer out. */
export const recordColdStartFailure = (
  deviceFile: string,
  cell: string,
  unmeasuredFile: string,
  message: string,
): void => {
  appendFileSync(deviceFile, `cold-start ${cell} measurement failed: ${message}\n`, "utf8");
  appendFileSync(unmeasuredFile, `${cell}\n`, "utf8");
};

export interface ColdStartCommandOptions {
  readonly config: CaptureConfig;
  readonly cell: string;
  readonly deviceFile: string;
  readonly unmeasuredFile: string;
  readonly adb?: string;
  readonly textOverride?: string;
  readonly timeoutMs?: number;
  readonly pollMs?: number;
  readonly adbCallTimeoutMs?: number;
}

/**
 * The whole cold-start step. A measurement that cannot run - a config with no
 * coldStartText, an adb that is not there - must leave the cell in the
 * unmeasured file before it throws, because the index warning is the only
 * thing that makes a missing number visible. Throwing with nothing written is
 * the same silent pass the sentinel cure was about, one layer out.
 */
export const runColdStart = (options: ColdStartCommandOptions): ColdStartMeasurement => {
  const text = coldStartTextFor(options.config, options.textOverride);
  if (text.length === 0) {
    recordColdStartFailure(
      options.deviceFile,
      options.cell,
      options.unmeasuredFile,
      "no coldStartText in the config",
    );
    throw new Error(
      "coldStartText: set it in the config (or pass --text) to measure a cold start",
    );
  }
  const measurement = measureColdStart({
    adb: options.adb ?? "adb",
    packageName: options.config.packageName,
    text,
    timeoutMs: options.timeoutMs ?? 60_000,
    pollMs: options.pollMs ?? 500,
    adbCallTimeoutMs: options.adbCallTimeoutMs ?? ADB_CALL_TIMEOUT_MS,
  });
  recordColdStart(options.deviceFile, options.cell, measurement, options.unmeasuredFile);
  return measurement;
};
