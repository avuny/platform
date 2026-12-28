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
import { appendFileSync } from "node:fs";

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

/** Append the measurement to the device record; returns true when measured. */
export const recordColdStart = (
  deviceFile: string,
  cell: string,
  measurement: ColdStartMeasurement,
): boolean => {
  appendFileSync(deviceFile, coldStartLines(cell, measurement).join("\n") + "\n", "utf8");
  return measurement.signInMs !== null;
};
