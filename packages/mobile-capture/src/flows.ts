// Flow contract: a cell's locale and scheme are config labels until the
// flow asserts that state on the device *before* it takes the screenshot.
// This module answers that question with line numbers, so a green run
// cannot produce an "ar, dark" cell that is an English light screen, and
// cannot claim an assertion that ran after the image was taken.
//
// Two limits are deliberate and are named in the README: assertions are
// read from `assertVisible` blocks only (a string in a comment or a tap
// does not count), and a capture flow may not use `runFlow`, because a
// sub-flow's assertions would be invisible to this checker and therefore
// unverified.

import type { CaptureCell } from "./config.js";

export interface FlowLine {
  readonly text: string;
  readonly line: number;
}

const isComment = (line: string): boolean => /^\s*#/.test(line);
const startsItem = (line: string): boolean => /^\s*-(\s|$)/.test(line);

const splitLines = (flowText: string): string[] => flowText.split(/\r?\n/);

/** 1-based line numbers of the steps that match a Maestro step name. */
const stepLines = (flowText: string, step: string): number[] => {
  const pattern = new RegExp(`^\\s*-\\s*${step}\\s*:`);
  const out: number[] = [];
  splitLines(flowText).forEach((line, index) => {
    if (pattern.test(line)) out.push(index + 1);
  });
  return out;
};

export const takeScreenshotLines = (flowText: string): number[] =>
  stepLines(flowText, "takeScreenshot");

export const runFlowLines = (flowText: string): number[] => stepLines(flowText, "runFlow");

/**
 * Every `assertVisible` block with the line it starts on. A block is the
 * item line plus the lines beneath it until the next item; comment-only
 * lines are dropped, so a commented-out `text:` is not an assertion.
 */
export const assertions = (flowText: string): FlowLine[] => {
  const lines = splitLines(flowText);
  const out: FlowLine[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    if (!/^\s*-\s*assertVisible\s*:/.test(line)) continue;
    const block: string[] = [line];
    for (let next = index + 1; next < lines.length; next += 1) {
      const child = lines[next] ?? "";
      if (startsItem(child)) break;
      if (isComment(child)) continue;
      block.push(child);
    }
    out.push({ text: block.join("\n"), line: index + 1 });
  }
  return out;
};

/**
 * Problems with one flow: it must assert every string the cell claims, and
 * it must do so above the `takeScreenshot` step that produces the cell's
 * image. Messages carry both line numbers so the fix is a line, not a
 * search.
 */
export const flowProblems = (cell: CaptureCell, flowText: string): string[] => {
  const problems: string[] = [];
  const shots = takeScreenshotLines(flowText);
  const firstShot = shots[0];

  if (firstShot === undefined) {
    problems.push(`${cell.name}: ${cell.flow} has no takeScreenshot step - the cell captures nothing`);
  }

  const boundary = firstShot ?? Number.POSITIVE_INFINITY;
  const blocks = assertions(flowText);

  for (const needle of cell.expect) {
    const hits = blocks.filter((block) => block.text.includes(needle));
    if (hits.some((block) => block.line < boundary)) continue;
    const late = hits[0];
    problems.push(
      late === undefined
        ? `${cell.name}: ${cell.flow} never asserts "${needle}" - the cell's locale/scheme claim is unproven`
        : `${cell.name}: ${cell.flow} asserts "${needle}" at line ${late.line}, after the takeScreenshot at line ${boundary} - the image is taken before that assertion runs`,
    );
  }

  for (const line of runFlowLines(flowText)) {
    problems.push(
      `${cell.name}: ${cell.flow} uses runFlow at line ${line} - capture flows must be self-contained, because the checker does not resolve subflows and an assertion inside one would go unverified`,
    );
  }

  return problems;
};
