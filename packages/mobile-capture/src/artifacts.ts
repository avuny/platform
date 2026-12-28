// Artifact layout: one directory per cell, one index that names every
// file with its locale and scheme. The index is the review surface: a
// reviewer links the artifact and names the images inspected, so the
// index has to be readable without the harness in front of you.

import type { CaptureCell, CaptureConfig } from "./config.js";

export const ARTIFACT_INDEX = "index.md";
export const DIAGNOSTICS_DIR = "diagnostics";
export const SCREENSHOT_EXTENSIONS = [".png", ".jpg", ".jpeg"] as const;
/**
 * File names the harness writes as diagnostics rather than captures. The
 * runner puts them under `diagnostics/`, and they are excluded here as
 * well: a diagnostic image counted as a capture would make a failed cell
 * look captured, which is the one guard that separates a green job from
 * green evidence.
 */
export const DIAGNOSTIC_FILES = ["screen.png", "ui.xml"] as const;

export const cellDir = (cell: CaptureCell): string => cell.name;

/** Where a cell's screenshots land, relative to the artifact root. */
export const cellPath = (cell: CaptureCell): string => `${cellDir(cell)}/`;

/** Stable artifact name: repo workflow name plus the app package name. */
export const artifactName = (config: CaptureConfig): string =>
  `mobile-capture-${config.packageName.replace(/\./g, "-")}`;

export interface IndexFile {
  readonly cell: CaptureCell;
  readonly files: readonly string[];
  /**
   * True when the cell's flow failed. The run exits red on its own, but the
   * artifact outlives the run and is what a reviewer opens later: an index
   * that lists a failed cell's images as captures makes a red run read green.
   * The failure has to be in the index itself.
   */
  readonly failed?: boolean;
}

const isScreenshot = (file: string): boolean =>
  !(DIAGNOSTIC_FILES as readonly string[]).includes(file.toLowerCase()) &&
  SCREENSHOT_EXTENSIONS.some((extension) => file.toLowerCase().endsWith(extension));

/**
 * Build the index markdown. `files` are the file names found inside each
 * cell directory, so the index reports what the run actually produced
 * rather than what the config expected.
 */
export interface IndexOptions {
  /**
   * Cells whose cold start the runner could not measure. The ceiling is then
   * the only guard for them, which has to be visible rather than a silent
   * pass: a measurement that disappears quietly is not a guard.
   */
  readonly unmeasuredColdStart?: readonly string[];
}

export const renderIndex = (
  config: CaptureConfig,
  found: readonly IndexFile[],
  options: IndexOptions = {},
): string => {
  const lines: string[] = [];
  lines.push(`# Native captures — ${config.app}`);
  lines.push("");
  lines.push(
    `Android emulator run of \`${config.packageName}\`. Every image below was taken by the`,
  );
  lines.push("capture flow named beside it, on this run's head. Inspect them; a green run");
  lines.push("with no image named is not a review.");
  lines.push("");
  lines.push(
    "The locale and scheme on each cell are the config's labels. What the run checked is that",
  );
  lines.push("the flow asserted the strings listed for that cell on the device before it took the");
  lines.push("screenshot: a flow that does not assert them fails the run before the build starts.");
  lines.push("");
  lines.push(
    "A cell marked **FLOW FAILED** did not pass. Its images are failure evidence, not captures,",
  );
  lines.push("and they are left out of the capture count: a red run must not leave an index that");
  lines.push("reads green.");
  lines.push("");
  const unmeasured = options.unmeasuredColdStart ?? [];
  if (unmeasured.length > 0) {
    lines.push(
      `**Cold start not measured for: ${unmeasured.join(", ")}.** \`device.txt\` has no launch`,
    );
    lines.push(
      "time for those cells, so the sign-in ceiling is the only guard left for them - treat a",
    );
    lines.push("green cell there as unmeasured, not as checked.");
    lines.push("");
  }

  let total = 0;
  let failedCells = 0;
  for (const { cell, files, failed } of found) {
    const shots = files.filter(isScreenshot).sort();
    if (failed === true) failedCells += 1;
    else total += shots.length;
    lines.push(
      `## ${cell.name} — ${cell.locale}, ${cell.scheme}${failed === true ? " — **FLOW FAILED**" : ""}`,
    );
    lines.push("");
    lines.push(`Flow: \`${cell.flow}\``);
    lines.push("");
    lines.push(
      `Asserted on the device before capture: ${cell.expect.map((text) => `\`${text}\``).join(", ")}`,
    );
    lines.push("");
    if (failed === true) {
      lines.push(
        "_This cell's flow failed. The images below are what the device showed, kept as failure evidence; none of them is a capture._",
      );
      lines.push("");
    }
    if (shots.length === 0) {
      lines.push("_No screenshots produced by this cell._");
    } else {
      for (const file of shots) {
        lines.push(
          failed === true
            ? `- [${file}](${cellPath(cell)}${file}) — failure evidence`
            : `- [${file}](${cellPath(cell)}${file})`,
        );
      }
    }
    lines.push("");
  }

  lines.push("---");
  lines.push("");
  const failedNote =
    failedCells === 0
      ? ""
      : ` ${failedCells} cell(s) failed; their images are failure evidence, not captures.`;
  lines.push(
    `${found.length} cell(s), ${total} screenshot(s).${failedNote} Missing cells are a config error, not a run result.`,
  );
  lines.push("");
  return lines.join("\n");
};

/** A cell that produced no screenshots fails the run. */
export const emptyCells = (found: readonly IndexFile[]): string[] =>
  found.filter(({ files }) => !files.some(isScreenshot)).map(({ cell }) => cell.name);
