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
}

export interface ColdStartMeasurement {
  readonly firstFrameMs: number | null;
  readonly signInMs: number | null;
}

const run = (adb: string, args: readonly string[]): string => {
  const result = spawnSync(adb, [...args], { encoding: "utf8" });
  return result.stdout ?? "";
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

  run(options.adb, ["shell", "pm", "clear", options.packageName]);
  const startedAt = Date.now();
  const started = run(options.adb, [
    "shell", "am", "start", "-W",
    "-a", "android.intent.action.MAIN",
    "-c", "android.intent.category.LAUNCHER",
    "-p", options.packageName,
  ]);
  const total = /TotalTime:\s*(\d+)/.exec(started);
  const firstFrameMs = total ? Number(total[1]) : null;

  let signInMs: number | null = null;
  while (options.text.length > 0) {
    if (Date.now() - startedAt > timeoutMs) break;
    run(options.adb, ["shell", "uiautomator", "dump", "/sdcard/ui-cold-start.xml"]);
    const dump = run(options.adb, ["shell", "cat", "/sdcard/ui-cold-start.xml"]);
    if (dump.includes(options.text)) {
      signInMs = Date.now() - startedAt;
      break;
    }
    sleep(pollMs);
  }
  return { firstFrameMs, signInMs };
};

/** The two lines a reader sees, labelled so neither is read as the other. */
export const coldStartLines = (cell: string, m: ColdStartMeasurement): string[] => [
  `cold-start ${cell} first frame (am start -W TotalTime): ${m.firstFrameMs ?? "unmeasured"} ms`,
  `cold-start ${cell} sign-in text on device (from launch, cleared data): ${
    m.signInMs ?? "unmeasured"
  } ms`,
];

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
