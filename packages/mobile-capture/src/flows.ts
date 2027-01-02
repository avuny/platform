// Flow contract: a cell's locale and scheme are config labels until the
// flow asserts that state on the device *before* it takes the screenshot.
// This module answers that question with line numbers, so a green run
// cannot produce an "ar, dark" cell that is an English light screen, and
// cannot claim an assertion that ran after the image was taken.
//
// Four limits are deliberate and are named in the README: assertions are
// read from `assertVisible` blocks only (a string in a comment or a tap
// does not count); a capture flow may not use `runFlow`, because a
// sub-flow's assertions would be invisible to this checker and therefore
// unverified; an assertion may not carry an `optional:` key in any form
// (any YAML spelling of its value - `TRUE`, `!!bool true`, an alias -
// because this checker does not parse YAML, so it rejects the key itself)
// or an interpolated `when:`, because Maestro lets both continue without stopping
// the flow, so the step would prove nothing while the index claimed it had;
// and a capture flow may not use `repeat` or `while`, because an assertion
// nested inside one may never run while looking unconditional above the
// screenshot - the checker does not parse their control flow, so it
// rejects the constructs until it can (gate finding on PR #179).

import type { CaptureCell } from "./config.js";

export interface FlowLine {
  readonly text: string;
  readonly line: number;
}

const isComment = (line: string): boolean => /^\s*#/.test(line);
// Anchored on the shapes that actually disable an assertion, not on the bare
// words: UI copy legitimately contains "When: 10:00" or a label starting
// "Optional:", and rejecting that would fail a correct flow for its text.
// Quoted copy is stripped before matching, so only an unquoted key counts;
// a quoted key (`"optional":`) is unquoted first, because YAML treats it as
// the same key. The `optional` key is rejected whatever its value: YAML
// spells boolean true many ways (`true`, `True`, `TRUE`, `!!bool true`, an
// alias to an anchored true) and this checker does not parse YAML, so
// matching one spelling would let the others disable the assertion while
// the index claimed it ran (gate finding on PR #179). Dropping the key is
// always available; `optional: false` proves nothing extra either.
const unquoteModifierKey = (line: string): string =>
  line.replace(/(["'])(optional|when)\1(\s*:)/g, "$2$3");
const stripQuotedCopy = (line: string): string =>
  unquoteModifierKey(line).replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, '""');
const MODIFIER = /\b(optional\s*:|when\s*:\s*\$\{)/;

const modifierName = (text: string): string =>
  /\boptional\s*:/.test(stripQuotedCopy(text)) ? "optional" : "when";
const hasModifier = (line: string): boolean => MODIFIER.test(stripQuotedCopy(line));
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

export interface LoopStep {
  readonly line: number;
  readonly step: string;
}

/** `repeat`/`while` steps, whose nested assertions may never run. */
export const loopSteps = (flowText: string): LoopStep[] => [
  ...stepLines(flowText, "repeat").map((line) => ({ line, step: "repeat" })),
  ...stepLines(flowText, "while").map((line) => ({ line, step: "while" })),
];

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

export interface FlowModifier {
  /** The assertVisible block the modifier sits in. */
  readonly blockLine: number;
  /** The line the modifier appears on. */
  readonly line: number;
  /** `optional` or `when`. */
  readonly modifier: string;
}

/**
 * Modifiers that make an assertion unable to fail the flow. Maestro runs an
 * `optional` step and continues if it fails, and a `when` step only runs
 * conditionally, so either one turns the assertion into decoration while
 * the index still says the state was asserted.
 */
export const assertionModifiers = (flowText: string): FlowModifier[] => {
  const lines = splitLines(flowText);
  const out: FlowModifier[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    if (!/^\s*-\s*assertVisible\s*:/.test(line)) continue;
    if (hasModifier(line)) {
      out.push({ blockLine: index + 1, line: index + 1, modifier: modifierName(line) });
    }
    for (let next = index + 1; next < lines.length; next += 1) {
      const child = lines[next] ?? "";
      if (startsItem(child)) break;
      if (isComment(child)) continue;
      if (hasModifier(child)) {
        out.push({ blockLine: index + 1, line: next + 1, modifier: modifierName(child) });
      }
    }
  }
  return out;
};

/**
 * Problems with one flow: it must assert every string the cell claims, and
 * it must do so above the `takeScreenshot` step that produces the cell's
 * image. Messages carry both line numbers so the fix is a line, not a
 * search.
 */
export const flowProblems = (cell: CaptureCell, flowText: string): string[] =>
  flowProblemsFor(cell.name, cell.flow, cell.expect, flowText);

/**
 * The same contract for one phase flow of a multi-phase cell. Only the
 * entry phase carries the cell's locale/scheme `expect` strings (later
 * phases continue a journey already proven to be in that state, and
 * their screens need not repeat them); every phase must still capture
 * something and obey the self-contained/no-loop/no-modifier rules, or a
 * later phase could silently photograph nothing.
 */
export const phaseFlowProblems = (
  cell: CaptureCell,
  phaseFlow: string,
  flowText: string,
): string[] => flowProblemsFor(cell.name, phaseFlow, [], flowText);

const flowProblemsFor = (
  cellName: string,
  flow: string,
  expect: readonly string[],
  flowText: string,
): string[] => {
  const problems: string[] = [];
  const shots = takeScreenshotLines(flowText);
  const firstShot = shots[0];

  if (firstShot === undefined) {
    problems.push(`${cellName}: ${flow} has no takeScreenshot step - the cell captures nothing`);
  }

  const boundary = firstShot ?? Number.POSITIVE_INFINITY;
  const blocks = assertions(flowText);

  for (const needle of expect) {
    const hits = blocks.filter((block) => block.text.includes(needle));
    if (hits.some((block) => block.line < boundary)) continue;
    const late = hits[0];
    problems.push(
      late === undefined
        ? `${cellName}: ${flow} never asserts "${needle}" - the cell's locale/scheme claim is unproven`
        : `${cellName}: ${flow} asserts "${needle}" at line ${late.line}, after the takeScreenshot at line ${boundary} - the image is taken before that assertion runs`,
    );
  }

  for (const line of runFlowLines(flowText)) {
    problems.push(
      `${cellName}: ${flow} uses runFlow at line ${line} - capture flows must be self-contained, because the checker does not resolve subflows and an assertion inside one would go unverified; inline the steps instead`,
    );
  }

  for (const { line, step } of loopSteps(flowText)) {
    problems.push(
      `${cellName}: ${flow} uses ${step} at line ${line} - capture flows may not loop, because an assertion nested inside ${step} may never run and the checker does not parse its control flow; assert unconditionally instead`,
    );
  }

  for (const { blockLine, line, modifier } of assertionModifiers(flowText)) {
    problems.push(
      modifier === "optional"
        ? `${cellName}: ${flow} marks the assertVisible at line ${blockLine} optional at line ${line} - an optional assertion continues after it fails, so it proves nothing; drop \`optional\``
        : `${cellName}: ${flow} guards the assertVisible at line ${blockLine} with \`when\` at line ${line} - a conditional assertion may never run, so it proves nothing; assert it unconditionally`,
    );
  }

  return problems;
};
