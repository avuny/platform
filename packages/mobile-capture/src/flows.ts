// Flow contract: a cell's locale and scheme are config labels until the
// flow asserts that state on the running app. This module reads a flow
// file and answers whether it asserts what the cell claims, so a green
// run cannot produce an "ar, dark" cell that is an English light screen.

import type { CaptureCell } from "./config.js";

/**
 * The text of every `assertVisible` block in a Maestro flow. A block is
 * the item line plus any indented lines under it, which covers both the
 * `- assertVisible: "text"` form and the `- assertVisible:` with
 * `text:` beneath it form.
 */
export const assertedStrings = (flowText: string): string[] => {
  const lines = flowText.split(/\r?\n/);
  const out: string[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    if (!/^\s*-\s*assertVisible:/.test(line)) continue;
    const block = [line];
    for (let next = index + 1; next < lines.length; next += 1) {
      const child = lines[next] ?? "";
      if (/^\s*-/.test(child)) break;
      block.push(child);
    }
    out.push(block.join("\n"));
  }
  return out;
};

/** Problems with one flow: it must assert every string the cell claims. */
export const flowProblems = (cell: CaptureCell, flowText: string): string[] => {
  const asserted = assertedStrings(flowText);
  return cell.expect
    .filter((needle) => !asserted.some((block) => block.includes(needle)))
    .map(
      (needle) =>
        `${cell.name}: ${cell.flow} never asserts "${needle}" - the cell's locale/scheme claim is unproven`,
    );
};
