#!/usr/bin/env node
// Review-skill clause guard (039 audit slice, 29 Dec 2026): the
// binding review clauses in .agents/skills/review/SKILL.md must not
// silently disappear in a later edit. The 29 Dec audit asks adopted
// fleet-wide were: guard/test records quote mutation/inversion
// results, rendered states are enumerated (incl. opacity/
// compositing), tally/count claims are re-derived in-record, and
// the binding exact-head Codex/GPT gate stands with author
// disposition verified by both fleet reviewers. The gate and
// disposition clauses are codified verbatim in the skill file; the
// first three asks are board-adopted but not yet codified there in
// those words (codifying them edits .agents/skills/**, a T3 owner-
// approval change), so this guard pins the existing binding text
// that implements each ask — mutation pin + quoted runs, exact-head
// captures across dark/light and error/empty/stale states, row-by-
// row / cell-by-cell verification instead of summary assertion.
// When the T3 codification lands, add its exact phrases as new
// patterns below in the same PR; until then a pattern here going
// red means a binding clause was removed or weakened, and the cure
// is restoring it, never deleting the pattern to go green.
// Usage: node scripts/check-review-skill.mjs [path]
// (path defaults to .agents/skills/review/SKILL.md under the cwd;
// a directory argument is treated as a repo root. Mutated copies
// are exercised by check-review-skill.test.mjs.)
import { existsSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

const arg = process.argv[2];
let file = arg ? resolve(arg) : join(process.cwd(), ".agents", "skills", "review", "SKILL.md");
if (existsSync(file) && statSync(file).isDirectory())
  file = join(file, ".agents", "skills", "review", "SKILL.md");

if (!existsSync(file)) {
  console.error(`check-review-skill: ${file} does not exist — the sole binding home for review is missing`);
  process.exit(1);
}

// Strip HTML comments first: a clause wrapped in <!-- ... --> is
// removed from the rendered instructions, so it must not satisfy a
// pattern. Then collapse whitespace so rewrapping a paragraph is
// not a failure; removing or weakening a clause still is.
const text = readFileSync(file, "utf8")
  .replace(/<!--[\s\S]*?(?:-->|$)/g, " ")
  .replace(/\s+/g, " ");

// Each group names the audit ask / binding rule it pins; every
// pattern in the group must match or the guard fails naming the
// group, so a cure knows which clause went missing.
const CLAUSES = [
  ["sole binding home", [/Sole binding home for review/]],
  [
    "binding exact-head Codex/GPT gate",
    [
      /No PR merges before a Codex\/GPT review comment at the exact head/,
      /a missing or stale-head Codex\/GPT comment holds press/,
      /Waiver is Khaled only, named PR and head/,
      /A new head needs a delta Codex\/GPT review on the new head/,
      /the prior disposition carries only for unchanged findings, named as carried/,
    ],
  ],
  [
    "author disposition per finding",
    [
      /Author disposition per finding/,
      /\*\*FIXED\*\* \+ proof at the exact head/,
      /\*\*NOT APPLICABLE\*\* \+ repo\/decision citation/,
      /\*\*DEFERRED-TINY\*\* \+ cost>benefit \+ owner \+ follow-up issue/,
      /An undispositioned finding blocks merge/,
    ],
  ],
  [
    "disposition verified by both fleet reviewers",
    [
      /Both fleet reviewers verify the disposition/,
      /a second non-author verifier is still required for the disposition check/,
      /author disposition verified by both fleet reviewers/,
      /before approving; an approval without that check is invalid \(step 8\)/,
    ],
  ],
  [
    "mutation/inversion result quoted in the record",
    [
      /Mutation pin \(tests\/proof\)/,
      /delete or disable the wiring call: a test must go red/,
      /Runs by me: <commands \+ results/,
    ],
  ],
  [
    "rendered states enumerated and inspected",
    [
      /inspect exact-head captures, Arabic \+ dark\/light/,
      /Dark AND light, EN\/AR RTL/,
      /captures inspected, not just attached/,
      /error\/empty\/stale distinct/,
      /Missing capture = criterion not verified\./,
    ],
  ],
  [
    "tally/count claims re-derived, not asserted from summary",
    [
      /verified row by row with the rows shown/,
      /asserting it from the summary is an invalid approval/,
      /cell by cell across all documents, not spot-checks/,
    ],
  ],
  [
    "bypass enumeration for guards",
    [
      /Bypass enumeration \(adversarial/,
      /table every surface that can defeat it and probe each row/,
    ],
  ],
  [
    "merge gate conditions",
    [/Merge only when all hold, re-checked minutes before pressing/],
  ],
  [
    "invalid approval and author-never-merges",
    [
      /\*\*Invalid approval:\*\* a record missing any checklist element/,
      /is invalid\. The coordinator returns it and the PR does not merge on it/,
      /the author never merges their own PR/,
      /A new head voids prior records/,
    ],
  ],
];

const errors = [];
let patterns = 0;
for (const [group, groupPatterns] of CLAUSES) {
  for (const pattern of groupPatterns) {
    patterns += 1;
    if (!pattern.test(text))
      errors.push(`${file}: missing binding clause [${group}]: ${pattern}`);
  }
}

if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log(
  `check-review-skill OK (${CLAUSES.length} clause groups, ${patterns} patterns, exact-head gate + disposition + audit asks pinned)`,
);
