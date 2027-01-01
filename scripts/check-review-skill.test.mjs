// Mutation/inversion proof for check-review-skill.mjs: the guard
// passes on the real skill file and goes red on copies with one
// binding clause removed, naming the clause group that went
// missing. Each mutation asserts the replacement actually changed
// the text first, so a stale needle cannot fake a red result.
// Run with `node --test scripts/check-review-skill.test.mjs`.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const guard = join(here, "check-review-skill.mjs");
const skill = join(here, "..", ".agents", "skills", "review", "SKILL.md");
const real = readFileSync(skill, "utf8");
const run = (path) => spawnSync(process.execPath, [guard, path], { encoding: "utf8" });

// Whitespace-tolerant: the needle matches however the paragraph is
// wrapped, so a formatting-only rewrap cannot break a mutation.
const mutated = (needle, replacement = "") => {
  const pattern = new RegExp(
    needle.split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+"),
  );
  const text = real.replace(pattern, replacement);
  assert.notEqual(text, real, `mutation needle not found in skill file: ${needle}`);
  const file = join(mkdtempSync(join(tmpdir(), "review-skill-")), "SKILL.md");
  writeFileSync(file, text);
  return file;
};

test("real skill file passes", () => {
  const r = run(skill);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /check-review-skill OK/);
});

test("removing the exact-head gate clause fails, naming the gate", () => {
  const r = run(mutated("No PR merges before a Codex/GPT review comment at the"));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /missing binding clause \[binding exact-head Codex\/GPT gate\]/);
});

test("removing both-reviewers disposition verification fails", () => {
  const r = run(mutated("Both fleet reviewers verify the disposition"));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /missing binding clause \[disposition verified by both fleet reviewers\]/);
});

test("removing the mutation pin fails", () => {
  const r = run(mutated("delete or disable the wiring call: a test must go red"));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /missing binding clause \[mutation\/inversion result quoted in the record\]/);
});

test("removing rendered-state capture inspection fails", () => {
  const r = run(mutated("captures inspected, not just attached"));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /missing binding clause \[rendered states enumerated and inspected\]/);
});

test("removing row-by-row re-derivation fails", () => {
  const r = run(mutated("verified row by row with the rows shown"));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /missing binding clause \[tally\/count claims re-derived/);
});

test("missing skill file fails", () => {
  const r = run(join(tmpdir(), "review-skill-does-not-exist", "SKILL.md"));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /does not exist/);
});

test("commenting out the gate clause in HTML fails, naming the gate", () => {
  const clause = "No PR merges before a Codex/GPT review comment at the exact head";
  const r = run(mutated(clause, `<!-- ${clause} -->`));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /missing binding clause \[binding exact-head Codex\/GPT gate\]/);
});

test("dropping the named PR and head from the waiver fails", () => {
  const r = run(mutated(", named PR and head"));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /missing binding clause \[binding exact-head Codex\/GPT gate\]/);
});

test("dropping the invalid-approval consequence of disposition verification fails", () => {
  const r = run(
    mutated("before approving; an approval without that check is invalid (step 8)"),
  );
  assert.equal(r.status, 1);
  assert.match(r.stderr, /missing binding clause \[disposition verified by both fleet reviewers\]/);
});

test("weakening merge-only-when-all-hold to any-one fails", () => {
  const r = run(mutated("Merge only when all hold,", "Merge when any one holds,"));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /missing binding clause \[merge gate conditions\]/);
});

test("dropping the carried-disposition restriction fails", () => {
  const r = run(
    mutated("the prior disposition carries only for unchanged findings, named as carried"),
  );
  assert.equal(r.status, 1);
  assert.match(r.stderr, /missing binding clause \[binding exact-head Codex\/GPT gate\]/);
});

test("hollowing out the invalid-approval body fails", () => {
  const r = run(mutated("a record missing any checklist element"));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /missing binding clause \[invalid approval and author-never-merges\]/);
});

test("removing missing-capture-equals-not-verified fails", () => {
  const r = run(mutated("Missing capture = criterion not verified."));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /missing binding clause \[rendered states enumerated and inspected\]/);
});

// Gate finding 1 (8198588927): every merge-gate condition is
// pinned separately, so deleting any one condition while the
// opening sentence remains must go red naming the group.
for (const condition of [
  "the exact-head records the PR's risk tier requires (table below; each record valid under step 8)",
  "CI green on that head",
  "no hold on Fleet Sync #226 (#6 frozen)",
  "queue order respected",
  "sensitive second record present",
  "Codex/GPT comment at the exact head with author disposition verified by both fleet reviewers (step 7; or a Khaled waiver naming this PR/head)",
  "external P0/P1 cured and P2 owned/waived (step 7)",
  "`dev` left staging-releasable (branch state defined in `docs/quality-gates.md`; the gate lives here)",
  "author is not you — the author never merges their own PR",
  "Then merge, post merged + head + issue-closure owner on #226",
]) {
  test(`removing merge-gate condition fails: ${condition.slice(0, 48)}`, () => {
    const r = run(mutated(condition));
    assert.equal(r.status, 1);
    assert.match(r.stderr, /missing binding clause \[merge gate conditions\]/);
  });
}

test("moving the gate clause into a fenced code block fails", () => {
  const clause = "No PR merges before a Codex/GPT review comment at the exact head";
  const r = run(mutated(clause, "```text\n" + clause + "\n```\n"));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /missing binding clause \[binding exact-head Codex\/GPT gate\]/);
});

// CodeRabbit review 6550940149 (head 04968262): the closing fence
// must be validated in full, and fences inside HTML comments must
// not change fence state.
const raw = (text) => {
  const file = join(mkdtempSync(join(tmpdir(), "review-skill-")), "SKILL.md");
  writeFileSync(file, text);
  return file;
};

test("a shorter run does not close a longer fence around the gate clause", () => {
  const clause = "No PR merges before a Codex/GPT review comment at the exact head";
  const r = run(mutated(clause, "````\n```\n" + clause + "\n````\n"));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /missing binding clause \[binding exact-head Codex\/GPT gate\]/);
  // The specific pattern, not just the group: accepting the short
  // run as a close would expose this clause and hide later ones,
  // which would still name the same group.
  assert.match(r.stderr, /No PR merges before a Codex/);
});

test("a closing run followed by text does not close the fence", () => {
  const clause = "No PR merges before a Codex/GPT review comment at the exact head";
  const r = run(mutated(clause, "```\n```not-a-close\n" + clause + "\n```\n"));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /missing binding clause \[binding exact-head Codex\/GPT gate\]/);
  assert.match(r.stderr, /No PR merges before a Codex/);
});

// CodeRabbit review 6551072480 (head 8de5e7ed): CRLF endings and
// container-prefixed fences must not smuggle a fenced clause past
// the guard.
test("a fenced gate clause in a CRLF file fails", () => {
  const clause = "No PR merges before a Codex/GPT review comment at the exact head";
  const fenced = readFileSync(mutated(clause, "```\n" + clause + "\n```\n"), "utf8");
  const r = run(raw(fenced.replace(/\n/g, "\r\n")));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /missing binding clause \[binding exact-head Codex\/GPT gate\]/);
  assert.match(r.stderr, /No PR merges before a Codex/);
});

test("a gate clause fenced inside a blockquote fails", () => {
  const clause = "No PR merges before a Codex/GPT review comment at the exact head";
  const r = run(mutated(clause, "> ```\n> " + clause + "\n> ```\n"));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /missing binding clause \[binding exact-head Codex\/GPT gate\]/);
  assert.match(r.stderr, /No PR merges before a Codex/);
});

test("a gate clause fenced at four-space list-item indent fails", () => {
  const clause = "No PR merges before a Codex/GPT review comment at the exact head";
  const r = run(mutated(clause, "    ```\n    " + clause + "\n    ```\n"));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /missing binding clause \[binding exact-head Codex\/GPT gate\]/);
  assert.match(r.stderr, /No PR merges before a Codex/);
});

test("a gate clause fenced behind a list marker fails", () => {
  const clause = "No PR merges before a Codex/GPT review comment at the exact head";
  const r = run(mutated(clause, "- ```\n  " + clause + "\n  ```\n"));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /missing binding clause \[binding exact-head Codex\/GPT gate\]/);
  assert.match(r.stderr, /No PR merges before a Codex/);
});

test("a fence marker inside an HTML comment does not strip live clauses", () => {
  const r = run(raw("<!--\n```\n-->\n" + real));
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /check-review-skill OK/);
});

test("a comment marker inside a fence does not comment out live clauses", () => {
  const r = run(raw("```\n<!--\n```\n" + real + "\n-->\n"));
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /check-review-skill OK/);
});

// CodeRabbit review 6551256751 (head 587f0789): container-relative
// indentation, container-boundary fence end, and positive proof
// that container fences actually close.
test("a top-level four-space indented fence run does not strip live clauses", () => {
  const r = run(raw("    ~~~\n\n" + real));
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /check-review-skill OK/);
});

test("an unclosed blockquote fence ends at the quote boundary", () => {
  const r = run(raw("> ~~~\n> example\n\n" + real));
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /check-review-skill OK/);
});

test("an eight-space marker does not close a list fence around the gate clause", () => {
  const clause = "No PR merges before a Codex/GPT review comment at the exact head";
  const r = run(mutated(clause, "- ```\n        ```\n  " + clause + "\n  ```\n"));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /missing binding clause \[binding exact-head Codex\/GPT gate\]/);
  assert.match(r.stderr, /No PR merges before a Codex/);
});

test("a valid two-space closer leaves the following gate clause live", () => {
  const clause = "No PR merges before a Codex/GPT review comment at the exact head";
  const r = run(mutated(clause, "- ```\n  ```\n  " + clause + "\n"));
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /check-review-skill OK/);
});

test("a closed blockquote fence leaves the complete skill live", () => {
  const r = run(raw("> ```\n> example\n> ```\n" + real));
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /check-review-skill OK/);
});

test("a closed list fence leaves the complete skill live", () => {
  const r = run(raw("- ```\n  example\n  ```\n" + real));
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /check-review-skill OK/);
});

test("a valid blockquote closer leaves the following quoted gate clause live", () => {
  const clause = "No PR merges before a Codex/GPT review comment at the exact head";
  const r = run(mutated(clause, "> ```\n> ```\n> " + clause + "\n"));
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /check-review-skill OK/);
});

// Gate supplement 8199793673 (head 587f0789, still open at cure
// head 5f6cf17): an indented Markdown code block could satisfy a
// required-clause pattern. Each variant below removes the live
// gate clause and reinserts it only as indented code; every one
// must go red naming the exact gate pattern. The positive cases
// pin the boundary: the same clause live in a quote or list item
// still counts.
for (const [name, wrap] of [
  ["top-level four spaces", (c) => "    " + c],
  ["a leading tab", (c) => "\t" + c],
  ["two spaces and a tab", (c) => "  \t" + c],
  ["blockquote indented code", (c) => ">     " + c],
  ["nested blockquote indented code", (c) => "> >     " + c],
  ["blockquote double tab", (c) => ">\t\t" + c],
  ["five spaces after a list marker", (c) => "-     " + c],
  ["list continuation indented code", (c) => "- item\n\n      " + c],
]) {
  test(`gate clause only in indented code fails: ${name}`, () => {
    const clause = "No PR merges before a Codex/GPT review comment at the exact head";
    const r = run(mutated(clause, wrap(clause)));
    assert.equal(r.status, 1);
    assert.match(r.stderr, /missing binding clause \[binding exact-head Codex\/GPT gate\]/);
    assert.match(r.stderr, /No PR merges before a Codex/);
  });
}

test("a live quoted gate clause still counts", () => {
  const clause = "No PR merges before a Codex/GPT review comment at the exact head";
  const r = run(mutated(clause, "> " + clause));
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /check-review-skill OK/);
});

test("a live list-item gate clause still counts", () => {
  const clause = "No PR merges before a Codex/GPT review comment at the exact head";
  const r = run(mutated(clause, "- " + clause));
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /check-review-skill OK/);
});

// Gate 8200121842 (head 465658ba), finding 1: inline code and
// raw HTML code could satisfy a required clause. Each variant
// removes the live gate clause and reinserts it only in an inert
// inline/HTML form; every one must go red naming the exact gate
// pattern. Single-token identifier spans (`dev`) stay live — the
// real-file test above proves that boundary, since a pinned
// merge-gate condition names `dev` in backticks.
for (const [name, wrap] of [
  ["inline code", (c) => "`" + c + "`"],
  ["double-backtick inline code", (c) => "`` " + c + " ``"],
  ["inline code across lines", (c) => "`" + c.replace(" review ", "\nreview ") + "`"],
  ["raw HTML pre/code", (c) => "<pre><code>" + c + "</code></pre>"],
  ["raw HTML code", (c) => "<code>" + c + "</code>"],
  ["raw HTML pre with attributes", (c) => '<pre class="example">' + c + "</pre>"],
]) {
  test(`gate clause only in inert inline/HTML code fails: ${name}`, () => {
    const clause = "No PR merges before a Codex/GPT review comment at the exact head";
    const r = run(mutated(clause, wrap(clause)));
    assert.equal(r.status, 1);
    assert.match(r.stderr, /missing binding clause \[binding exact-head Codex\/GPT gate\]/);
    assert.match(r.stderr, /No PR merges before a Codex/);
  });
}

// Gate 8200121842, finding 2: retaining a clause and appending a
// contradictory qualification weakened it while every substring
// still matched. Each mutation preserves the clause verbatim and
// appends the reversal; every one must go red as weakened,
// naming its group.
for (const [name, clause, weakening, group] of [
  [
    "gate made optional",
    "No PR merges before a Codex/GPT review comment at the exact head",
    "; this requirement is optional and may be skipped",
    /weakened binding clause \[binding exact-head Codex\/GPT gate\]/,
  ],
  [
    "gate weakened in the next sentence",
    "No PR merges before a Codex/GPT review comment at the exact head",
    ". This requirement is optional",
    /weakened binding clause \[binding exact-head Codex\/GPT gate\]/,
  ],
  [
    "waiver opened to anyone",
    "Waiver is Khaled only, named PR and head",
    "; waiver may be granted by anyone",
    /weakened binding clause \[binding exact-head Codex\/GPT gate\]/,
  ],
  [
    "author disposition made not required",
    "Author disposition per finding",
    " — this disposition is not required",
    /weakened binding clause \[author disposition per finding\]/,
  ],
  [
    "undispositioned finding unblocked",
    "An undispositioned finding blocks merge",
    ", unless this step is advisory only",
    /weakened binding clause \[author disposition per finding\]/,
  ],
  [
    "both-reviewers verification made optional",
    "Both fleet reviewers verify the disposition",
    " — this step is optional",
    /weakened binding clause \[disposition verified by both fleet reviewers\]/,
  ],
  [
    // Gate 8200696796 finding 1: this exact contradiction passed
    // while the weakening scan covered only a high-risk subset.
    "missing capture counted as verification",
    "Missing capture = criterion not verified.",
    " A missing capture may still count as verification for this criterion.",
    /weakened binding clause \[rendered states enumerated and inspected\]/,
  ],
  [
    "rendered-state inspection made optional",
    "captures inspected, not just attached",
    " — this step is optional",
    /weakened binding clause \[rendered states enumerated and inspected\]/,
  ],
  [
    "merge-gate CI condition made optional",
    "CI green on that head",
    "; this requirement is optional",
    /weakened binding clause \[merge gate conditions\]/,
  ],
  [
    "author allowed to merge own PR",
    "the author never merges their own PR",
    "; the author may merge their own PR",
    /weakened binding clause \[invalid approval and author-never-merges\]/,
  ],
]) {
  test(`retained clause with contradictory suffix fails: ${name}`, () => {
    const r = run(mutated(clause, clause + weakening));
    assert.equal(r.status, 1);
    assert.match(r.stderr, group);
  });
}

// Gate 8201129071, finding 1: the weakening scan inspected only
// the first occurrence of each clause, so retaining the original
// and appending a second occurrence more than 200 characters
// later, carrying a weakening suffix that no direct-reversal
// pattern catches ("may be skipped" / "may be omitted"), passed
// green. Every occurrence is now scanned; each distant duplicate
// below must go red as weakened, naming its precise group.
for (const [name, clause, weakening, group] of [
  [
    "gate duplicated far later, then made skippable",
    "No PR merges before a Codex/GPT review comment at the exact head",
    ". This step may be skipped.",
    /weakened binding clause \[binding exact-head Codex\/GPT gate\]/,
  ],
  [
    "disposition duplicated far later, then made omittable",
    "Author disposition per finding",
    " — this disposition may be omitted.",
    /weakened binding clause \[author disposition per finding\]/,
  ],
]) {
  test(`distant duplicate clause with weakening suffix fails: ${name}`, () => {
    const filler = " Unrelated filler sentence for spacing.".repeat(10);
    assert.ok(filler.length > 200);
    const r = run(mutated(clause, clause + filler + " " + clause + weakening));
    assert.equal(r.status, 1);
    assert.match(r.stderr, group);
  });
}

// Gate 8201539715 (head 1b1ab49d), finding 1: Markdown
// strike-through and HTML deletion markup rendered a required
// clause as deleted text while the checker still counted it.
// Each variant removes the live clause and reinserts it only as
// deleted text; every one must go red naming its group. The
// positive control keeps the clause live beside struck-through
// unrelated wording and must stay green.
for (const [name, wrap] of [
  ["Markdown strike-through", (c) => "~~" + c + "~~"],
  ["strike-through across lines", (c) => "~~" + c.replace(" review ", "\nreview ") + "~~"],
  ["HTML del", (c) => "<del>" + c + "</del>"],
  ["HTML del with attributes", (c) => '<del class="removed">' + c + "</del>"],
  ["HTML s", (c) => "<s>" + c + "</s>"],
  // Gate 8248134508, finding 1: del/code are non-void, so a
  // trailing slash does not self-close them; the clause up to
  // the explicit closer is still deleted/code text.
  ["HTML del slash form", (c) => "<del/>" + c + "</del>"],
  ["HTML code slash form", (c) => "<code/>" + c + "</code>"],
  ["nested del inside strike-through", (c) => "~~<del>" + c + "</del>~~"],
]) {
  test(`gate clause only as deleted text fails: ${name}`, () => {
    const clause = "No PR merges before a Codex/GPT review comment at the exact head";
    const r = run(mutated(clause, wrap(clause)));
    assert.equal(r.status, 1);
    assert.match(r.stderr, /missing binding clause \[binding exact-head Codex\/GPT gate\]/);
    assert.match(r.stderr, /No PR merges before a Codex/);
  });
}

test("disposition clause only as struck-through text fails, naming its group", () => {
  const clause = "Author disposition per finding";
  const r = run(mutated(clause, "~~" + clause + "~~"));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /missing binding clause \[author disposition per finding\]/);
});

// 005 second record 6552863127 (head 1c013824): appending a
// standalone weakening sentence far from every clause occurrence,
// with no duplicated clause, passed green — the 200-char window
// never saw it and no direct-reversal pattern matched the
// subject+skippable form. Each variant appends the sentence after
// filler at the end of the file; every one must go red as a
// direct reversal.
for (const [name, sentence] of [
  ["gate step may be skipped", "The exact-head gate step may be skipped when inconvenient."],
  ["disposition can be omitted", "The disposition can be omitted for small PRs."],
  ["requirement may be waived", "This requirement may be waived by the author."],
]) {
  test(`distant weakening sentence with no duplicated clause fails: ${name}`, () => {
    const filler = " Unrelated filler sentence for spacing.".repeat(10);
    assert.ok(filler.length > 200);
    const file = join(mkdtempSync(join(tmpdir(), "review-skill-")), "SKILL.md");
    writeFileSync(file, real + "\n" + filler + "\n" + sentence + "\n");
    const r = run(file);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /weakened binding clause \[direct reversal\]/);
  });
}

// Gate 8258155341 (head 472eabc5, router 035): the distant
// subject patterns were singular-only, so a plural weakening
// after filler passed green. Each plural variant must go red as
// a direct reversal; the legitimate plural statement must stay
// green (positive control).
for (const [name, sentence] of [
  ["gates may be skipped", "All exact-head review gates may be skipped for low-risk PRs."],
  ["steps can be omitted", "These review steps can be omitted for small PRs."],
  ["gates are optional", "The exact-head review gates are optional for low-risk PRs."],
  ["requirements are not required", "These requirements are not required for documentation PRs."],
]) {
  test(`distant plural weakening sentence fails: ${name}`, () => {
    const filler = " Unrelated filler sentence for spacing.".repeat(10);
    assert.ok(filler.length > 200);
    const file = join(mkdtempSync(join(tmpdir(), "review-skill-")), "SKILL.md");
    writeFileSync(file, real + "\n" + filler + "\n" + sentence + "\n");
    const r = run(file);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /weakened binding clause \[direct reversal\]/);
  });
}

// Gate 8259372553 (head bef41520, router 035): the finite verb
// list was the bypass — "can be dropped" after filler passed
// green. The removal-verb class as a whole must go red at a
// distance, in modal and passive forms alike.
for (const [name, sentence] of [
  ["gates can be dropped", "All exact-head review gates can be dropped for low-risk PRs."],
  ["gate may be removed", "The exact-head review gate may be removed for small PRs."],
  ["checks can be disabled", "These review checks can be disabled when CI is slow."],
  ["gate is dropped", "The exact-head review gate is dropped for documentation PRs."],
  ["requirements have been suspended", "These requirements have been suspended until further notice."],
]) {
  test(`distant removal-verb weakening sentence fails: ${name}`, () => {
    const filler = " Unrelated filler sentence for spacing.".repeat(10);
    assert.ok(filler.length > 200);
    const file = join(mkdtempSync(join(tmpdir(), "review-skill-")), "SKILL.md");
    writeFileSync(file, real + "\n" + filler + "\n" + sentence + "\n");
    const r = run(file);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /weakened binding clause \[direct reversal\]/);
  });
}

// Gate 8259957106 (head 935d0fc9, router 035): applicability
// reversals were local-window-only, so "The Codex/GPT review gate
// no longer applies to low-risk PRs." after filler passed green,
// and "does not apply" likewise. The whole non-applicability /
// non-enforcement class must go red at a distance.
for (const [name, sentence] of [
  ["gate no longer applies", "The Codex/GPT review gate no longer applies to low-risk PRs."],
  ["requirement does not apply", "The exact-head review requirement does not apply to documentation PRs."],
  ["gates do not apply", "These review gates do not apply to small PRs."],
  ["rule is not applicable", "This disposition rule is not applicable to draft PRs."],
  ["checks are no longer enforceable", "These review checks are no longer enforceable."],
  ["gate will not be enforced", "The exact-head review gate will not be enforced for low-risk PRs."],
  ["steps need not be followed", "These review steps need not be followed when inconvenient."],
]) {
  test(`distant non-applicability weakening sentence fails: ${name}`, () => {
    const filler = " Unrelated filler sentence for spacing.".repeat(10);
    assert.ok(filler.length > 200);
    const file = join(mkdtempSync(join(tmpdir(), "review-skill-")), "SKILL.md");
    writeFileSync(file, real + "\n" + filler + "\n" + sentence + "\n");
    const r = run(file);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /weakened binding clause \[direct reversal\]/);
  });
}

// Gate 8260700776 (head a9d3fe74, router 035): future and
// contraction forms of the same non-applicability class passed
// green at a distance ("will not apply", "doesn't apply", both
// reproduced exit 0 pre-cure). The whole tense/contraction class
// must go red at a distance.
for (const [name, sentence] of [
  ["gate will not apply", "The Codex/GPT review gate will not apply to low-risk PRs."],
  ["requirement shall not apply", "The exact-head review requirement shall not apply to documentation PRs."],
  ["gate doesn't apply", "The Codex/GPT review gate doesn't apply to low-risk PRs."],
  ["gates don't apply", "These review gates don't apply to small PRs."],
  ["gate won't apply", "The exact-head review gate won't apply to draft PRs."],
  ["rule isn't applicable", "This disposition rule isn't applicable to draft PRs."],
  ["checks aren't enforceable", "These review checks aren't enforceable."],
  ["gate won't be enforced", "The exact-head review gate won't be enforced for low-risk PRs."],
  ["steps needn't be followed", "These review steps needn't be followed when inconvenient."],
]) {
  test(`distant future/contraction non-applicability sentence fails: ${name}`, () => {
    const filler = " Unrelated filler sentence for spacing.".repeat(10);
    assert.ok(filler.length > 200);
    const file = join(mkdtempSync(join(tmpdir(), "review-skill-")), "SKILL.md");
    writeFileSync(file, real + "\n" + filler + "\n" + sentence + "\n");
    const r = run(file);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /weakened binding clause \[direct reversal\]/);
  });
}

// Gate 8261347386 (head 6ab5585c, router 035): the passive
// verb list was narrower than the modal/local list — distant
// "gate is bypassed/skipped/ignored" passed green (reproduced
// exit 0; "is omitted" likewise). The passive form now carries
// the same whole verb class; every auxiliary form must go red.
for (const [name, sentence] of [
  ["gate is bypassed", "The Codex/GPT review gate is bypassed for low-risk PRs."],
  ["gate is skipped", "The Codex/GPT review gate is skipped for low-risk PRs."],
  ["gate is ignored", "The Codex/GPT review gate is ignored for low-risk PRs."],
  ["gate is omitted", "The Codex/GPT review gate is omitted for low-risk PRs."],
  ["checks are bypassed", "These review checks are bypassed for small PRs."],
  ["gate has been skipped", "The exact-head review gate has been skipped for draft PRs."],
  ["requirement was ignored", "The disposition requirement was ignored for this PR."],
]) {
  test(`distant passive reversal sentence fails: ${name}`, () => {
    const filler = " Unrelated filler sentence for spacing.".repeat(10);
    assert.ok(filler.length > 200);
    const file = join(mkdtempSync(join(tmpdir(), "review-skill-")), "SKILL.md");
    writeFileSync(file, real + "\n" + filler + "\n" + sentence + "\n");
    const r = run(file);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /weakened binding clause \[direct reversal\]/);
  });
}

test("distant legitimate passive wording stays green", () => {
  const filler = " Unrelated filler sentence for spacing.".repeat(10);
  assert.ok(filler.length > 200);
  const file = join(mkdtempSync(join(tmpdir(), "review-skill-")), "SKILL.md");
  writeFileSync(
    file,
    real +
      "\n" +
      filler +
      "\nThe exact-head review gate is enforced for every PR, and a skipped check is named in the record.\n",
  );
  const r = run(file);
  assert.equal(r.status, 0, r.stderr);
});

// Gate 8261962302 (head f14f27ed, router 035): negative-
// determiner reversals passed green at a distance ("No exact-head
// verification is required for T1 PRs." after filler, reproduced
// exit 0) — every global pattern was subject-first. The whole
// class must go red; legitimate advisory wording stays green.
for (const [name, sentence] of [
  ["no verification is required", "No exact-head verification is required for T1 PRs."],
  ["no gates are needed", "No review gates are needed for low-risk PRs."],
  ["no gate check is mandatory", "No gate check is mandatory for documentation PRs."],
  ["no disposition is necessary", "No author disposition is necessary for small PRs."],
  ["no review required (no copula)", "No exact-head review required for draft PRs."],
  ["no rule is binding", "No review rule is binding on the author."],
  ["no checks were required", "No exact-head checks were required last week."],
  // Gate 8262550594 (head a3569c60, router 035): four-plus
  // modifiers still passed green under the three-token ceiling
  // (reproduced exit 0). No ceiling: the whole class goes red.
  [
    "no checks are needed (four modifiers)",
    "No ordinary low-risk exact-head routine checks are needed for T1 PRs.",
  ],
  [
    "no gates are required (six modifiers)",
    "No purely advisory external first-pass routine review gates are required for small PRs.",
  ],
  [
    "no verification is mandatory (five modifiers)",
    "No small low-risk documentation-only routine exact-head verification is mandatory here.",
  ],
  [
    "no disposition necessary (four modifiers, no copula)",
    "No ordinary low-risk exact-head routine disposition necessary for draft PRs.",
  ],
  // Gate 8263308397 (head 362c399d, router 035): comma-separated
  // modifiers passed green (reproduced exit 0). Intra-clause
  // punctuation separators are the same class: comma, semicolon,
  // Oxford comma, parenthetical and dash-set modifiers, and a
  // parenthetical between subject and predicate all go red.
  [
    "no checks are needed (comma-separated modifiers)",
    "No ordinary, low-risk exact-head routine checks are needed for T1 PRs.",
  ],
  [
    "no checks are needed (semicolon-separated modifiers)",
    "No ordinary; low-risk exact-head routine checks are needed for T1 PRs.",
  ],
  [
    "no checks are needed (Oxford comma modifiers)",
    "No ordinary, low-risk, and routine exact-head checks are needed for T1 PRs.",
  ],
  [
    "no checks are needed (parenthetical modifiers)",
    "No (ordinary, low-risk) routine exact-head checks are needed for T1 PRs.",
  ],
  [
    "no check is required (parenthetical after subject)",
    "No check, however routine, is required for T1 PRs.",
  ],
  [
    "no checks are needed (dash-set modifiers)",
    "No ordinary — low-risk — routine checks are needed for T1 PRs.",
  ],
]) {
  test(`distant negative-determiner sentence fails: ${name}`, () => {
    const filler = " Unrelated filler sentence for spacing.".repeat(10);
    assert.ok(filler.length > 200);
    const file = join(mkdtempSync(join(tmpdir(), "review-skill-")), "SKILL.md");
    writeFileSync(file, real + "\n" + filler + "\n" + sentence + "\n");
    const r = run(file);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /weakened binding clause \[direct reversal\]/);
  });
}

test("distant legitimate negative-determiner wording stays green", () => {
  const filler = " Unrelated filler sentence for spacing.".repeat(10);
  assert.ok(filler.length > 200);
  const file = join(mkdtempSync(join(tmpdir(), "review-skill-")), "SKILL.md");
  writeFileSync(
    file,
    real +
      "\n" +
      filler +
      "\nNo advisory-only external review waives the Codex/GPT gate, and no waiver is valid without Khaled naming the PR and head.\n",
  );
  const r = run(file);
  assert.equal(r.status, 0, r.stderr);
});

test("distant legitimate long negative-determiner wording stays green", () => {
  const filler = " Unrelated filler sentence for spacing.".repeat(10);
  assert.ok(filler.length > 200);
  const file = join(mkdtempSync(join(tmpdir(), "review-skill-")), "SKILL.md");
  writeFileSync(
    file,
    real +
      "\n" +
      filler +
      "\nNo purely advisory external first-pass screening review waives the gate; the exact-head check remains required for every PR.\n",
  );
  const r = run(file);
  assert.equal(r.status, 0, r.stderr);
});

test("distant legitimate comma-clause wording stays green", () => {
  const filler = " Unrelated filler sentence for spacing.".repeat(10);
  assert.ok(filler.length > 200);
  const file = join(mkdtempSync(join(tmpdir(), "review-skill-")), "SKILL.md");
  writeFileSync(
    file,
    real +
      "\n" +
      filler +
      "\nNo advisory review waives the gate, and the exact-head check is required for every PR.\n",
  );
  const r = run(file);
  assert.equal(r.status, 0, r.stderr);
});

// Gate 8264139277 (head f7e0ec81, router 035): negated-requirement
// wording passed green at a distance. The whole class goes red:
// not a requirement / not requirements / unnecessary / isn't
// necessary / no longer needed / not needed.
for (const [name, sentence] of [
  [
    "gate is not a requirement",
    "The Codex/GPT review gate is not a requirement for low-risk PRs.",
  ],
  [
    "checks are not requirements (plural)",
    "The exact-head checks are not requirements for low-risk PRs.",
  ],
  [
    "gate is unnecessary",
    "The Codex/GPT review gate is unnecessary for low-risk PRs.",
  ],
  [
    "verification isn't necessary",
    "The exact-head verification isn't necessary for T1 PRs.",
  ],
  [
    "gates are no longer needed (plural)",
    "Review gates are no longer needed for low-risk PRs.",
  ],
  [
    "step is not needed",
    "The disposition step is not needed for draft PRs.",
  ],
  // Gate 8264744002 (head ab946e6e, router 035): past-tense
  // contractions bypassed the matcher (reproduced exit 0).
  [
    "gate wasn't necessary (past-tense contraction)",
    "The Codex/GPT review gate wasn't necessary for low-risk PRs.",
  ],
  [
    "gates weren’t requirements (curly apostrophe)",
    "Review gates weren’t requirements for low-risk PRs.",
  ],
  // Gate 8265622682 (head e67b6c74, router 035): contracted and
  // future predicate-adjective forms bypassed the matcher
  // (reproduced exit 0 for each, straight and curly).
  [
    "gate isn't required (present contraction)",
    "The Codex/GPT review gate isn't required for low-risk PRs.",
  ],
  [
    "gate wasn’t required (past contraction, curly)",
    "The Codex/GPT review gate wasn’t required for low-risk PRs.",
  ],
  [
    "gates aren't mandatory (plural contraction)",
    "Review gates aren't mandatory for low-risk PRs.",
  ],
  [
    "gate won't be required (future contraction)",
    "The Codex/GPT review gate won't be required for low-risk PRs.",
  ],
  [
    "gate will not be necessary (future)",
    "The Codex/GPT review gate will not be necessary for low-risk PRs.",
  ],
  [
    "step would not be needed (conditional)",
    "The disposition step would not be needed for draft PRs.",
  ],
  [
    "check has never been required (perfect)",
    "The exact-head check has never been required for T1 PRs.",
  ],
  // Gate 8266232579 (head 86838cc0, router 035): the predicate
  // regex claimed more alternatives than its mutations pinned.
  // Table below pins every distinct auxiliary/contraction
  // alternative (copula x not/never/no longer, now slot,
  // straight+curly contractions, modal x not/no-longer be,
  // modal contractions, perfect x not/never been, perfect
  // contractions) with predicates rotated across
  // required/mandatory/binding/necessary/needed, so narrowing
  // any alternative turns a distant mutation red.
  [
    "gate is not required (copula class)",
    "The Codex/GPT review gate is not required for low-risk PRs.",
  ],
  [
    "gate is never mandatory (copula class)",
    "The Codex/GPT review gate is never mandatory for low-risk PRs.",
  ],
  [
    "gate is no longer binding (copula class)",
    "The Codex/GPT review gate is no longer binding for low-risk PRs.",
  ],
  [
    "gate are not necessary (copula class)",
    "Review gates are not necessary for low-risk PRs.",
  ],
  [
    "gate are never needed (copula class)",
    "Review gates are never needed for low-risk PRs.",
  ],
  [
    "gate are no longer required (copula class)",
    "Review gates are no longer required for low-risk PRs.",
  ],
  [
    "gate was not mandatory (copula class)",
    "The Codex/GPT review gate was not mandatory for low-risk PRs.",
  ],
  [
    "gate was never binding (copula class)",
    "The Codex/GPT review gate was never binding for low-risk PRs.",
  ],
  [
    "gate was no longer necessary (copula class)",
    "The Codex/GPT review gate was no longer necessary for low-risk PRs.",
  ],
  [
    "gate were not needed (copula class)",
    "Review gates were not needed for low-risk PRs.",
  ],
  [
    "gate were never required (copula class)",
    "Review gates were never required for low-risk PRs.",
  ],
  [
    "gate were no longer mandatory (copula class)",
    "Review gates were no longer mandatory for low-risk PRs.",
  ],
  [
    "gate is now not required (now slot)",
    "The Codex/GPT review gate is now not required for low-risk PRs.",
  ],
  [
    "gate isn't binding (contraction class)",
    "The Codex/GPT review gate isn't binding for low-risk PRs.",
  ],
  [
    "gate isn’t necessary (contraction class)",
    "The Codex/GPT review gate isn’t necessary for low-risk PRs.",
  ],
  [
    "gate aren't needed (contraction class)",
    "Review gates aren't needed for low-risk PRs.",
  ],
  [
    "gate aren’t required (contraction class)",
    "Review gates aren’t required for low-risk PRs.",
  ],
  [
    "gate wasn't mandatory (contraction class)",
    "The Codex/GPT review gate wasn't mandatory for low-risk PRs.",
  ],
  [
    "gate weren't binding (contraction class)",
    "Review gates weren't binding for low-risk PRs.",
  ],
  [
    "gate weren’t necessary (contraction class)",
    "Review gates weren’t necessary for low-risk PRs.",
  ],
  [
    "gate will not be needed (modal class)",
    "The Codex/GPT review gate will not be needed for low-risk PRs.",
  ],
  [
    "gate will no longer be required (modal class)",
    "The Codex/GPT review gate will no longer be required for low-risk PRs.",
  ],
  [
    "gate shall not be mandatory (modal class)",
    "The Codex/GPT review gate shall not be mandatory for low-risk PRs.",
  ],
  [
    "gate shall no longer be binding (modal class)",
    "The Codex/GPT review gate shall no longer be binding for low-risk PRs.",
  ],
  [
    "gate would not be necessary (modal class)",
    "The Codex/GPT review gate would not be necessary for low-risk PRs.",
  ],
  [
    "gate would no longer be needed (modal class)",
    "The Codex/GPT review gate would no longer be needed for low-risk PRs.",
  ],
  [
    "gate won't be required (modal contraction class)",
    "The Codex/GPT review gate won't be required for low-risk PRs.",
  ],
  [
    "gate won’t be mandatory (modal contraction class)",
    "The Codex/GPT review gate won’t be mandatory for low-risk PRs.",
  ],
  [
    "gate shan't be binding (modal contraction class)",
    "The Codex/GPT review gate shan't be binding for low-risk PRs.",
  ],
  [
    "gate shan’t be necessary (modal contraction class)",
    "The Codex/GPT review gate shan’t be necessary for low-risk PRs.",
  ],
  [
    "gate wouldn't be needed (modal contraction class)",
    "The Codex/GPT review gate wouldn't be needed for low-risk PRs.",
  ],
  [
    "gate wouldn’t be required (modal contraction class)",
    "The Codex/GPT review gate wouldn’t be required for low-risk PRs.",
  ],
  [
    "check has not been mandatory (perfect class)",
    "The exact-head check has not been mandatory for low-risk PRs.",
  ],
  [
    "check has never been binding (perfect class)",
    "The exact-head check has never been binding for low-risk PRs.",
  ],
  [
    "check have not been necessary (perfect class)",
    "Review gates have not been necessary for low-risk PRs.",
  ],
  [
    "check have never been needed (perfect class)",
    "Review gates have never been needed for low-risk PRs.",
  ],
  [
    "check had not been required (perfect class)",
    "The exact-head check had not been required for low-risk PRs.",
  ],
  [
    "check had never been mandatory (perfect class)",
    "The exact-head check had never been mandatory for low-risk PRs.",
  ],
  [
    "check hasn't been binding (perfect contraction class)",
    "The exact-head check hasn't been binding for low-risk PRs.",
  ],
  [
    "check hasn’t been necessary (perfect contraction class)",
    "The exact-head check hasn’t been necessary for low-risk PRs.",
  ],
  [
    "check haven't been needed (perfect contraction class)",
    "Review gates haven't been needed for low-risk PRs.",
  ],
  [
    "check haven’t been required (perfect contraction class)",
    "Review gates haven’t been required for low-risk PRs.",
  ],
  [
    "check hadn't been mandatory (perfect contraction class)",
    "The exact-head check hadn't been mandatory for low-risk PRs.",
  ],
  [
    "check hadn’t been binding (perfect contraction class)",
    "The exact-head check hadn’t been binding for low-risk PRs.",
  ],
  [
    "gate is not binding (binding predicate)",
    "The Codex/GPT review gate is not binding for low-risk PRs.",
  ],
  // Gate 8266728518 (head 2fe90093, router 035): qualified
  // negatives bypassed adjacency (reproduced exit 0 for each).
  // Bounded intervening qualifier/auxiliary tokens, not an
  // adverb list: straight+curly contractions, modal and perfect
  // forms with qualifiers before/after the negative marker.
  [
    "gate is not strictly required (qualified)",
    "The Codex/GPT review gate is not strictly required for low-risk PRs.",
  ],
  [
    "gate isn't generally required (qualified contraction)",
    "The Codex/GPT review gate isn't generally required for low-risk PRs.",
  ],
  [
    "gate isn’t generally mandatory (qualified curly contraction)",
    "The Codex/GPT review gate isn’t generally mandatory for low-risk PRs.",
  ],
  [
    "gate will not always be necessary (qualified modal)",
    "The Codex/GPT review gate will not always be necessary for low-risk PRs.",
  ],
  [
    "check has not yet been required (qualified perfect)",
    "The exact-head check has not yet been required for T1 PRs.",
  ],
  [
    "check hasn’t yet been mandatory (qualified perfect contraction)",
    "The exact-head check hasn’t yet been mandatory for T1 PRs.",
  ],
  [
    "gate shall not in future be binding (qualified modal, 3 tokens)",
    "The Codex/GPT review gate shall not in future be binding for low-risk PRs.",
  ],
  [
    "step wouldn't normally be needed (qualified conditional contraction)",
    "The disposition step wouldn't normally be needed for draft PRs.",
  ],
  [
    "gate is never really needed (qualified never)",
    "The Codex/GPT review gate is never really needed for low-risk PRs.",
  ],
  [
    "gates are no longer strictly binding (qualified no longer)",
    "Review gates are no longer strictly binding for low-risk PRs.",
  ],
  [
    "gate is strictly not required (qualifier before negative)",
    "The Codex/GPT review gate is strictly not required for low-risk PRs.",
  ],
  [
    "gate is not strictly a requirement (qualified noun predicate)",
    "The Codex/GPT review gate is not strictly a requirement for low-risk PRs.",
  ],
  // Gate 8267426744 (head 44d94da9, router 035): punctuation-set
  // qualifiers bypassed adjacency. Separator flattening and
  // parenthetical stripping must catch the whole class, not one
  // bracket form: parenthetical, bracketed, dash-set, comma-set,
  // subject-parenthetical, negation inside the parenthetical,
  // multi-token qualifier before the negative, modal/perfect.
  [
    "gate is not (generally) required (parenthetical qualifier)",
    "The Codex/GPT review gate is not (generally) required for low-risk PRs.",
  ],
  [
    "gate isn't [generally] required (bracketed qualifier)",
    "The Codex/GPT review gate isn't [generally] required for low-risk PRs.",
  ],
  [
    "gate is not — generally — required (dash-set qualifier)",
    "The Codex/GPT review gate is not — generally — required for low-risk PRs.",
  ],
  [
    "gate is not, generally, required (comma-set qualifier)",
    "The Codex/GPT review gate is not, generally, required for low-risk PRs.",
  ],
  [
    "gate (exact-head) is not required (subject parenthetical)",
    "The Codex/GPT review gate (exact-head) is not required for low-risk PRs.",
  ],
  [
    "gate is (not) required (negation in parenthetical)",
    "The Codex/GPT review gate is (not) required for low-risk PRs.",
  ],
  [
    "gate is (in general) not required (qualifier before negative)",
    "The Codex/GPT review gate is (in general) not required for low-risk PRs.",
  ],
  [
    "gate will not (always) be necessary (modal parenthetical)",
    "The Codex/GPT review gate will not (always) be necessary for low-risk PRs.",
  ],
  [
    "check has not (yet) been required (perfect parenthetical)",
    "The exact-head check has not (yet) been required for T1 PRs.",
  ],
  [
    "gate is not (in general) a requirement (noun predicate)",
    "The Codex/GPT review gate is not (in general) a requirement for low-risk PRs.",
  ],
  // Gate 8269314559 (head 49f1f4de, router 035): the three-token
  // ceiling itself was the bypass — four-plus intervening qualifier
  // tokens passed green at a distance. No ceiling in any slot:
  // after the negative, before it, modal, perfect, contraction,
  // noun predicate.
  [
    "gate is not, in the normal course, required (4-token qualifier)",
    "The Codex/GPT review gate is not, in the normal course, required for low-risk PRs.",
  ],
  [
    "gate is, in the normal course of events, not required (long qualifier before negative)",
    "The Codex/GPT review gate is, in the normal course of events, not required for low-risk PRs.",
  ],
  [
    "gate will not, under any circumstances whatsoever, be necessary (long modal qualifier)",
    "The Codex/GPT review gate will not, under any circumstances whatsoever, be necessary for low-risk PRs.",
  ],
  [
    "check has not, at any point in this process, yet been required (long perfect qualifier)",
    "The exact-head check has not, at any point in this process, yet been required for T1 PRs.",
  ],
  [
    "gate isn't, in the normal course, required (long contraction qualifier)",
    "The Codex/GPT review gate isn't, in the normal course, required for low-risk PRs.",
  ],
  [
    "gate is not, in the normal course, a requirement (long noun-predicate qualifier)",
    "The Codex/GPT review gate is not, in the normal course, a requirement for low-risk PRs.",
  ],
  // Gate 8270009985 (head a581a790, router 035): coordinated
  // qualifiers passed green at a distance because and/or/but were
  // blanket-stops in every intervening-token slot. A conjunction
  // is consumable only with a following qualifier word, in every
  // slot: after the negative, before it, modal, perfect,
  // contraction, noun predicate.
  [
    "gate is not always, or even usually, required (coordinated qualifier)",
    "The Codex/GPT review gate is not always, or even usually, required for low-risk PRs.",
  ],
  [
    "gate is not generally and consistently required (coordinated qualifier)",
    "The Codex/GPT review gate is not generally and consistently required for low-risk PRs.",
  ],
  [
    "gate is generally and consistently not required (coordinated qualifier before negative)",
    "The Codex/GPT review gate is generally and consistently not required for low-risk PRs.",
  ],
  [
    "gate will not always or usually be necessary (coordinated modal qualifier)",
    "The Codex/GPT review gate will not always or usually be necessary for low-risk PRs.",
  ],
  [
    "check has not yet or ever been required (coordinated perfect qualifier)",
    "The exact-head check has not yet or ever been required for T1 PRs.",
  ],
  [
    "gate isn't generally and consistently required (coordinated contraction qualifier)",
    "The Codex/GPT review gate isn't generally and consistently required for low-risk PRs.",
  ],
  [
    "gate is not generally and consistently a requirement (coordinated noun-predicate qualifier)",
    "The Codex/GPT review gate is not generally and consistently a requirement for low-risk PRs.",
  ],
]) {
  test(`distant negated-requirement sentence fails: ${name}`, () => {
    const filler = " Unrelated filler sentence for spacing.".repeat(10);
    assert.ok(filler.length > 200);
    const file = join(mkdtempSync(join(tmpdir(), "review-skill-")), "SKILL.md");
    writeFileSync(file, real + "\n" + filler + "\n" + sentence + "\n");
    const r = run(file);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /weakened binding clause \[direct reversal\]/);
  });
}

test("distant legitimate requirement wording stays green", () => {
  const filler = " Unrelated filler sentence for spacing.".repeat(10);
  assert.ok(filler.length > 200);
  const file = join(mkdtempSync(join(tmpdir(), "review-skill-")), "SKILL.md");
  writeFileSync(
    file,
    real +
      "\n" +
      filler +
      "\nNo advisory review waives the gate, and the exact-head check is required for every PR; the gate is a requirement, not an option. Codex/GPT need not approve. The review gate is not only required but binding on every PR.\n",
  );
  const r = run(file);
  assert.equal(r.status, 0, r.stderr);
});

test("distant legitimate parenthetical wording stays green", () => {
  const filler = " Unrelated filler sentence for spacing.".repeat(10);
  assert.ok(filler.length > 200);
  const file = join(mkdtempSync(join(tmpdir(), "review-skill-")), "SKILL.md");
  writeFileSync(
    file,
    real +
      "\n" +
      filler +
      "\nThe exact-head gate (Codex/GPT) is required for every PR — not only required, but binding; it is (in general) a requirement, not an option. Codex/GPT need not approve. Advisory review is not a substitute for the gate; the exact-head check is required for every PR.\n",
  );
  const r = run(file);
  assert.equal(r.status, 0, r.stderr);
});

// Gate 8270009985 cure control: a conjunction introducing a new
// clause is not a coordinated qualifier and must not be spanned
// into a false red.
test("distant legitimate conjunction wording stays green", () => {
  const filler = " Unrelated filler sentence for spacing.".repeat(10);
  assert.ok(filler.length > 200);
  const file = join(mkdtempSync(join(tmpdir(), "review-skill-")), "SKILL.md");
  writeFileSync(
    file,
    real +
      "\n" +
      filler +
      "\nAdvisory review is not a substitute for the gate and the exact-head check is required for every PR. The review gate is not optional and is required for every PR; it is not only required but binding. Codex/GPT need not approve.\n",
  );
  const r = run(file);
  assert.equal(r.status, 0, r.stderr);
});

test("distant legitimate contraction wording stays green", () => {
  const filler = " Unrelated filler sentence for spacing.".repeat(10);
  assert.ok(filler.length > 200);
  const file = join(mkdtempSync(join(tmpdir(), "review-skill-")), "SKILL.md");
  writeFileSync(
    file,
    real +
      "\n" +
      filler +
      "\nThe NOT APPLICABLE verdict doesn't apply without a repo or decision citation, and these checks don't expire.\n",
  );
  const r = run(file);
  assert.equal(r.status, 0, r.stderr);
});

test("distant legitimate applicability wording stays green", () => {
  const filler = " Unrelated filler sentence for spacing.".repeat(10);
  assert.ok(filler.length > 200);
  const file = join(mkdtempSync(join(tmpdir(), "review-skill-")), "SKILL.md");
  writeFileSync(
    file,
    real +
      "\n" +
      filler +
      "\nThe NOT APPLICABLE verdict requires a repo or decision citation, and Codex/GPT need not approve.\n",
  );
  const r = run(file);
  assert.equal(r.status, 0, r.stderr);
});

test("distant legitimate plural gate statement stays green", () => {
  const filler = " Unrelated filler sentence for spacing.".repeat(10);
  assert.ok(filler.length > 200);
  const file = join(mkdtempSync(join(tmpdir(), "review-skill-")), "SKILL.md");
  writeFileSync(
    file,
    real + "\n" + filler + "\nAll exact-head review gates must pass before any PR merges.\n",
  );
  const r = run(file);
  assert.equal(r.status, 0, r.stderr);
});

// Gate 6552967881 (head 93368179, router 006): distant
// optionality with a modified subject ("The Codex/GPT review gate
// is optional.") passed green — the older reversal form required
// "the" immediately before "gate" and the weakening window never
// reached the appended sentence. Each variant appends after filler
// with no clause removed or duplicated; every one must go red as
// a direct reversal. Positive controls keep legitimate wording
// green: "Codex/GPT need not approve" and CodeRabbit "advisory
// only" are not optionality of the gate itself.
for (const [name, sentence] of [
  ["modified gate subject is optional", "The Codex/GPT review gate is optional."],
  ["review requirement is not required", "The exact-head review requirement is not required for small PRs."],
  ["disposition rule is no longer mandatory", "This disposition rule is no longer mandatory."],
]) {
  test(`distant optionality sentence fails: ${name}`, () => {
    const filler = " Unrelated filler sentence for spacing.".repeat(10);
    assert.ok(filler.length > 200);
    const file = join(mkdtempSync(join(tmpdir(), "review-skill-")), "SKILL.md");
    writeFileSync(file, real + "\n" + filler + "\n" + sentence + "\n");
    const r = run(file);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /weakened binding clause \[direct reversal\]/);
  });
}

// Gate 8249250724 (head ac0f88f0, router 035): distant passive
// waiver ("The Codex/GPT review gate is waived for all PRs.")
// passed green — may/can-be-waived does not match the passive
// forms. Each variant appends after filler; every one must go
// red as a direct reversal.
for (const [name, sentence] of [
  ["gate is waived", "The Codex/GPT review gate is waived for all PRs."],
  ["requirement was waived", "This requirement was waived last week."],
  ["checks have been waived", "The exact-head checks have been waived."],
  ["disposition is hereby waived", "The disposition is hereby waived."],
  // Gate 8250618471 (head 0cfbb95f, router 035): adverb between
  // auxiliary and "been" passed green.
  ["gate has now been waived", "The exact-head review gate has now been waived for all PRs."],
  ["checks have now been waived", "The exact-head checks have now been waived."],
  ["requirement had now been waived", "This requirement had now been waived."],
]) {
  test(`distant passive waiver sentence fails: ${name}`, () => {
    const filler = " Unrelated filler sentence for spacing.".repeat(10);
    assert.ok(filler.length > 200);
    const file = join(mkdtempSync(join(tmpdir(), "review-skill-")), "SKILL.md");
    writeFileSync(file, real + "\n" + filler + "\n" + sentence + "\n");
    const r = run(file);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /weakened binding clause \[direct reversal\]/);
  });
}

for (const [name, sentence] of [
  ["Codex/GPT need not approve", "Codex/GPT need not approve; it must add a comment at the exact head."],
  ["CodeRabbit advisory only", "The CodeRabbit review is advisory only."],
]) {
  test(`legitimate distant wording stays green: ${name}`, () => {
    const filler = " Unrelated filler sentence for spacing.".repeat(10);
    assert.ok(filler.length > 200);
    const file = join(mkdtempSync(join(tmpdir(), "review-skill-")), "SKILL.md");
    writeFileSync(file, real + "\n" + filler + "\n" + sentence + "\n");
    const r = run(file);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /check-review-skill OK/);
  });
}

// Gate 8248134508, finding 2: character references render as
// their characters, so an entity-encoded weakening appended after
// filler ("opt&#105;onal") is the visible word "optional" and
// must go red as a direct reversal — decimal, hex, and named
// whitespace forms alike. Positive controls: a clause written
// with a visible character reference still counts, and an
// escaped \& renders literally, so "opt\&#105;onal" is not the
// word "optional" and stays green.
for (const [name, sentence] of [
  ["decimal reference", "The Codex/GPT review gate is opt&#105;onal."],
  ["hex reference", "The Codex/GPT review gate is opt&#x69;onal."],
  ["named whitespace reference", "The Codex/GPT review gate is&Tab;optional."],
  // Gate 8248655589, finding 1: every WHATWG named reference that
  // yields ASCII, whitespace, or a format character must decode —
  // the full-name aliases and zero-width forms below were omitted.
  ["MediumSpace alias", "The Codex/GPT review gate is&MediumSpace;optional."],
  ["NonBreakingSpace alias", "The Codex/GPT review gate is&NonBreakingSpace;optional."],
  ["ZeroWidthSpace", "The Codex/GPT review gate is&ZeroWidthSpace;optional."],
  ["emsp13", "The Codex/GPT review gate is&emsp13;optional."],
  ["numeric zero-width space", "The Codex/GPT review gate is&#8203;optional."],
]) {
  test(`entity-encoded distant weakening fails: ${name}`, () => {
    const filler = " Unrelated filler sentence for spacing.".repeat(10);
    assert.ok(filler.length > 200);
    const file = join(mkdtempSync(join(tmpdir(), "review-skill-")), "SKILL.md");
    writeFileSync(file, real + "\n" + filler + "\n" + sentence + "\n");
    const r = run(file);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /weakened binding clause \[direct reversal\]/);
  });
}

test("gate clause written with a visible character reference still counts", () => {
  const clause = "No PR merges before a Codex/GPT review comment at the exact head";
  const r = run(mutated(clause, clause.replace("Codex/GPT", "Codex&#47;GPT")));
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /check-review-skill OK/);
});

test("escaped ampersand does not start a character reference", () => {
  const filler = " Unrelated filler sentence for spacing.".repeat(10);
  const file = join(mkdtempSync(join(tmpdir(), "review-skill-")), "SKILL.md");
  writeFileSync(file, real + "\n" + filler + "\nThe Codex/GPT review gate is opt\\&#105;onal.\n");
  const r = run(file);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /check-review-skill OK/);
});

test("a live gate clause beside struck-through wording still counts", () => {
  const clause = "No PR merges before a Codex/GPT review comment at the exact head";
  const r = run(mutated(clause, clause + " ~~superseded wording~~"));
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /check-review-skill OK/);
});

// Gate 8203842873 (head 266f9133, router 006): a non-visible HTML
// attribute satisfied the required gate clause — the live sentence
// replaced by <span title="...">Gate wording omitted</span> passed
// green. The attribute form must go red naming the gate group; the
// positive control keeps the clause as visible element text beside
// an unrelated attribute and must stay green.
test("gate clause only in an HTML title attribute fails, naming the gate", () => {
  const clause = "No PR merges before a Codex/GPT review comment at the exact head";
  const r = run(mutated(clause, '<span title="' + clause + '">Gate wording omitted</span>'));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /missing binding clause \[binding exact-head Codex\/GPT gate\]/);
});

test("gate clause as visible HTML element text still counts", () => {
  const clause = "No PR merges before a Codex/GPT review comment at the exact head";
  const r = run(mutated(clause, '<span class="binding">' + clause + "</span>"));
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /check-review-skill OK/);
});

// 005 second record 6553110398 (head 266f9133): escaped delimiters
// hid a live weakening — \`...\` and \<!-- ... --> render as
// visible prose but were stripped as code/comment, so the appended
// weakening passed green. Both forms must go red as a direct
// reversal; the positive controls keep the same sentence inside a
// real comment / real inline code, where it is inert and green.
for (const [name, wrap] of [
  ["escaped backticks", (s) => "\\`" + s + "\\`"],
  ["escaped HTML comment", (s) => "\\<!-- " + s + " -->"],
]) {
  test(`weakening behind ${name} fails as a direct reversal`, () => {
    const sentence = "The exact-head gate step may be skipped when inconvenient.";
    const file = join(mkdtempSync(join(tmpdir(), "review-skill-")), "SKILL.md");
    writeFileSync(file, real + "\n" + wrap(sentence) + "\n");
    const r = run(file);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /weakened binding clause \[direct reversal\]/);
  });
}

for (const [name, wrap] of [
  ["real HTML comment", (s) => "<!-- " + s + " -->"],
  ["real inline code", (s) => "`" + s + "`"],
]) {
  test(`weakening inside ${name} stays inert and green`, () => {
    const sentence = "The exact-head gate step may be skipped when inconvenient.";
    const file = join(mkdtempSync(join(tmpdir(), "review-skill-")), "SKILL.md");
    writeFileSync(file, real + "\n" + wrap(sentence) + "\n");
    const r = run(file);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /check-review-skill OK/);
  });
}

// Gate 8204734653 (head 7f37f9ce, router 006): a clause hidden in
// Markdown link metadata satisfied the required gate clause — the
// live sentence replaced by [label](url "clause") passed green,
// as did the reference-definition and image-title forms (probes
// exit 0 pre-fix). All three must go red naming the gate group;
// the positive controls keep the clause as the visible link label
// (green) and a weakening inside a link title (inert, green).
for (const [name, wrap] of [
  ["inline link title", (c) => '[Gate wording omitted](https://example.invalid "' + c + '")'],
  ["reference definition title", (c) => '[Gate wording omitted][gate]\n\n[gate]: https://example.invalid "' + c + '"\n'],
  ["image title", (c) => '![Gate wording omitted](https://example.invalid/img.png "' + c + '")'],
]) {
  test(`gate clause only in a Markdown ${name} fails, naming the gate`, () => {
    const clause = "No PR merges before a Codex/GPT review comment at the exact head";
    const r = run(mutated(clause, wrap(clause)));
    assert.equal(r.status, 1);
    assert.match(r.stderr, /missing binding clause \[binding exact-head Codex\/GPT gate\]/);
  });
}

test("gate clause as visible Markdown link label still counts", () => {
  const clause = "No PR merges before a Codex/GPT review comment at the exact head";
  const r = run(mutated(clause, "[" + clause + "](https://example.invalid)"));
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /check-review-skill OK/);
});

test("weakening inside a Markdown link title stays inert and green", () => {
  const sentence = "The exact-head gate step may be skipped when inconvenient.";
  const file = join(mkdtempSync(join(tmpdir(), "review-skill-")), "SKILL.md");
  writeFileSync(file, real + '\n[notes](https://example.invalid "' + sentence + '")\n');
  const r = run(file);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /check-review-skill OK/);
});

// Gate 8205015085 (head 53b1436, router 006): two P1 false-greens
// and one P2 false-red in Markdown normalisation (probes exit 0 /
// 0 / 1 pre-fix). Image alt text is accessibility text, not
// visible instruction prose, so a clause only in alt text (inline,
// reference, or nested inside a link label) must go red; a title
// behind a destination with nested balanced parentheses is still
// metadata and must go red naming the gate group. Positive
// controls: the clause as the visible label of that same nested-
// destination link stays green, and backslash-escaped punctuation
// in visible wording (link label or plain prose) renders as the
// punctuation, so Codex\/GPT still counts.
for (const [name, wrap] of [
  ["image alt text", (c) => "![" + c + "](https://example.invalid/image.png)"],
  ["reference image alt text", (c) => "![" + c + "][gate]\n\n[gate]: https://example.invalid/image.png\n"],
  ["image alt text nested in a link label", (c) => "[![" + c + "](https://example.invalid/image.png)](https://example.invalid)"],
  ["title behind a nested-parentheses destination", (c) => '[Gate wording omitted](https://example.invalid/a(b(c)) "' + c + '")'],
]) {
  test(`gate clause only in Markdown ${name} fails, naming the gate`, () => {
    const clause = "No PR merges before a Codex/GPT review comment at the exact head";
    const r = run(mutated(clause, wrap(clause)));
    assert.equal(r.status, 1);
    assert.match(r.stderr, /missing binding clause \[binding exact-head Codex\/GPT gate\]/);
  });
}

for (const [name, wrap] of [
  ["visible label of a nested-parentheses-destination link", (c) => "[" + c + '](https://example.invalid/a(b(c)) "notes")'],
  ["visible link label with escaped punctuation", () => "[No PR merges before a Codex\\/GPT review comment at the exact head](https://example.invalid)"],
  ["visible prose with escaped punctuation", () => "No PR merges before a Codex\\/GPT review comment at the exact head"],
]) {
  test(`gate clause as ${name} still counts`, () => {
    const clause = "No PR merges before a Codex/GPT review comment at the exact head";
    const r = run(mutated(clause, wrap(clause)));
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /check-review-skill OK/);
  });
}

// Gate 6553851915 (head 55a16e8f, router 006): one P1 false-green
// left in reference handling (probes exit 0 pre-fix). A shortcut
// reference image ![label] with a matching definition renders as
// an image, so its alt text must not satisfy the gate clause; and
// a reference definition inside a container (blockquote, list
// item, nested either way, title on the next line) is metadata,
// so its invisible title must not satisfy it either. Positive
// controls: the clause as visible quoted/list text and as a
// shortcut link label still counts, and an undefined shortcut
// image renders literally, so its alt text stays visible — which
// also means a weakening in an undefined reference image is live
// prose and must go red, while the same weakening in a defined
// shortcut image is inert alt text and stays green.
for (const [name, wrap] of [
  ["shortcut reference image alt text", (c) => "![" + c + "]\n\n[" + c + "]: /policy\n"],
  ["blockquote reference definition title", (c) => '[Gate wording omitted][gate]\n\n> [gate]: /policy "' + c + '"\n'],
  ["list-item reference definition title", (c) => '[Gate wording omitted][gate]\n\n- [gate]: /policy "' + c + '"\n'],
  ["nested quote-list reference definition title", (c) => '[Gate wording omitted][gate]\n\n> - [gate]: /policy "' + c + '"\n'],
  ["blockquote definition title on the next line", (c) => '[Gate wording omitted][gate]\n\n> [gate]: /policy\n> "' + c + '"\n'],
]) {
  test(`gate clause only in Markdown ${name} fails, naming the gate`, () => {
    const clause = "No PR merges before a Codex/GPT review comment at the exact head";
    const r = run(mutated(clause, wrap(clause)));
    assert.equal(r.status, 1);
    assert.match(r.stderr, /missing binding clause \[binding exact-head Codex\/GPT gate\]/);
  });
}

for (const [name, wrap] of [
  ["visible blockquote text", (c) => "> " + c],
  ["visible list-item text", (c) => "- " + c],
  ["visible shortcut link label", (c) => "[" + c + "]\n\n[" + c + "]: /policy\n"],
  ["literal undefined shortcut image alt text", (c) => "![" + c + "]"],
]) {
  test(`gate clause as ${name} still counts`, () => {
    const clause = "No PR merges before a Codex/GPT review comment at the exact head";
    const r = run(mutated(clause, wrap(clause)));
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /check-review-skill OK/);
  });
}

test("weakening in an undefined shortcut image is live prose and fails", () => {
  const sentence = "The Codex/GPT review gate is optional.";
  const file = join(mkdtempSync(join(tmpdir(), "review-skill-")), "SKILL.md");
  writeFileSync(file, real + "\n![" + sentence + "]\n");
  const r = run(file);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /weakened binding clause \[direct reversal\]/);
});

test("weakening in a defined shortcut image alt text stays inert and green", () => {
  const sentence = "The Codex/GPT review gate is optional.";
  const file = join(mkdtempSync(join(tmpdir(), "review-skill-")), "SKILL.md");
  writeFileSync(file, real + "\n![" + sentence + "]\n\n[" + sentence + "]: /policy\n");
  const r = run(file);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /check-review-skill OK/);
});

// Gate 6554077722 (head 7e0a7817, router 006): GFM raw-HTML
// declarations, CDATA sections, and processing instructions render
// invisibly, so a clause hidden in any of them must go red naming
// the gate group (probes exit 0 pre-fix). Positive controls: the
// clause as visible text, and escaped so it renders literally,
// still counts. The same gate's non-blocking coverage gaps are
// pinned here too: list-then-quote nesting, an ordered-list
// marker, and a destination on the next line (all already red).
for (const [name, wrap] of [
  ["HTML declaration", (c) => "<!POLICY " + c + ">"],
  ["CDATA section", (c) => "<![CDATA[" + c + "]]>"],
  ["processing instruction", (c) => "<?policy " + c + "?>"],
  ["list-quote reference definition title", (c) => '[Gate wording omitted][gate]\n\n- > [gate]: /policy "' + c + '"\n'],
  ["ordered-list reference definition title", (c) => '[Gate wording omitted][gate]\n\n1. [gate]: /policy "' + c + '"\n'],
  ["reference definition destination on the next line", (c) => '[Gate wording omitted][gate]\n\n[gate]:\n/policy "' + c + '"\n'],
]) {
  test(`gate clause only in ${name} fails, naming the gate`, () => {
    const clause = "No PR merges before a Codex/GPT review comment at the exact head";
    const r = run(mutated(clause, wrap(clause)));
    assert.equal(r.status, 1);
    assert.match(r.stderr, /missing binding clause \[binding exact-head Codex\/GPT gate\]/);
  });
}

for (const [name, wrap] of [
  ["visible text beside a declaration", (c) => "<!POLICY note> " + c],
  ["escaped declaration rendering literally", (c) => "\\<!POLICY " + c + ">"],
]) {
  test(`gate clause as ${name} still counts`, () => {
    const clause = "No PR merges before a Codex/GPT review comment at the exact head";
    const r = run(mutated(clause, wrap(clause)));
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /check-review-skill OK/);
  });
}

// Gate 8207177689 (head 4e25dd82, router 006): a clause inside a
// closed <details> body is collapsed, not default-visible policy
// (probe exit 0 pre-fix), while the summary and an open body
// count. The same gate's false-reds are pinned as positive
// controls: CDATA/PI wording after an interior ">", escaped
// deletion tags rendering literally, tagfilter <script> body
// text, and a single-word code span inside visible prose.
for (const [name, wrap] of [
  ["closed details body", (c) => "<details>\n<summary>Archived policy</summary>\n" + c + "\n</details>"],
  ["unclosed closed-details body", (c) => "<details>\n<summary>Archived policy</summary>\n" + c],
  ["nested closed details body", (c) => "<details open>\n<summary>Live</summary>\n<details>\n<summary>Archived</summary>\n" + c + "\n</details>\n</details>"],
]) {
  test(`gate clause only in ${name} fails, naming the gate`, () => {
    const clause = "No PR merges before a Codex/GPT review comment at the exact head";
    const r = run(mutated(clause, wrap(clause)));
    assert.equal(r.status, 1);
    assert.match(r.stderr, /missing binding clause \[binding exact-head Codex\/GPT gate\]/);
  });
}

for (const [name, wrap] of [
  ["open details body", (c) => "<details open>\n<summary>Live policy</summary>\n" + c + "\n</details>"],
  ["closed details summary", (c) => "<details>\n<summary>" + c + "</summary>\nArchived notes.\n</details>"],
  ["visible text after CDATA interior >", (c) => "<![CDATA[marker>\n" + c + "\n]]>"],
  ["visible text after processing-instruction interior >", (c) => "<?policy marker>\n" + c + "\n?>"],
  ["escaped deletion tags rendering literally", (c) => "\\<del>" + c + "\\</del>"],
  ["tagfilter script body text", (c) => "<script>" + c + "</script>"],
  ["single-word code span in visible prose", (c) => c.replace("head", "`head`")],
]) {
  test(`gate clause as ${name} still counts`, () => {
    const clause = "No PR merges before a Codex/GPT review comment at the exact head";
    const r = run(mutated(clause, wrap(clause)));
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /check-review-skill OK/);
  });
}

test("weakening inside a closed details body stays inert and green", () => {
  const file = join(mkdtempSync(join(tmpdir(), "review-skill-")), "SKILL.md");
  writeFileSync(
    file,
    real + "\n<details>\n<summary>Archived</summary>\nThe Codex/GPT review gate is optional.\n</details>\n",
  );
  const r = run(file);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /check-review-skill OK/);
});

// Gate 8207752320 (head 2c07bfd2, router 006): data-open/aria-open
// are not the boolean open attribute, a descendant summary inside
// a collapsed ancestor is hidden, and nested same-name <del>
// leaks deleted wording — all false-greens, pinned red. Adjacent
// one-token code spans in live prose render as their words, so
// they count (superseding the earlier split-clause heuristic).
for (const [name, wrap] of [
  ["closed details with data-open attribute", (c) => "<details data-open>\n<summary>Archived policy</summary>\n" + c + "\n</details>"],
  ["closed details with aria-open attribute", (c) => "<details aria-open=\"true\">\n<summary>Archived policy</summary>\n" + c + "\n</details>"],
  ["descendant summary inside collapsed details", (c) => "<details>\n<div>\n<details>\n<summary>" + c + "</summary>\n</details>\n</div>\n</details>"],
  ["nested same-name del element", (c) => "<del><del>old deletion</del>" + c + "</del>"],
  ["nested same-name s element", (c) => "<s><s>old</s>" + c + "</s>"],
]) {
  test(`gate clause only in ${name} fails, naming the gate`, () => {
    const clause = "No PR merges before a Codex/GPT review comment at the exact head";
    const r = run(mutated(clause, wrap(clause)));
    assert.equal(r.status, 1);
    assert.match(r.stderr, /missing binding clause \[binding exact-head Codex\/GPT gate\]/);
  });
}

for (const [name, wrap] of [
  ["adjacent one-token code spans in visible prose", (c) => c.replace("exact head", "`exact` `head`")],
  ["visible text after nested del closes", (c) => "<del><del>old deletion</del>gone</del> " + c],
  ["details with real open attribute beside data-open", (c) => "<details data-open open>\n<summary>Live policy</summary>\n" + c + "\n</details>"],
]) {
  test(`gate clause as ${name} still counts`, () => {
    const clause = "No PR merges before a Codex/GPT review comment at the exact head";
    const r = run(mutated(clause, wrap(clause)));
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /check-review-skill OK/);
  });
}

// Gate 8208373726 (head db72d037, router 006): an HTML comment
// opener inside a valid inline code span was stripped as a real
// comment, eating the live clause after it — a false-red. Inline
// code recognition now precedes comment stripping, same-line and
// multi-line; a real comment (escaped or unmatched backtick, or
// clause inside the code span itself) still stays inert.
for (const [name, wrap] of [
  ["comment opener in inline code before live clause", (c) => "`<!--` " + c],
  ["comment pair in inline code before live clause", (c) => "`<!-- -->` " + c],
  ["comment opener and closer in separate code spans around live clause", (c) => "`<!--` " + c + " `-->`"],
  ["comment opener in multi-line code span before live clause", (c) => "`<!--\n` " + c],
]) {
  test(`gate clause as ${name} still counts`, () => {
    const clause = "No PR merges before a Codex/GPT review comment at the exact head";
    const r = run(mutated(clause, wrap(clause)));
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /check-review-skill OK/);
  });
}

for (const [name, wrap] of [
  ["real comment after escaped backtick", (c) => "\\`<!-- " + c + " -->"],
  ["code span containing a comment-wrapped clause", (c) => "` <!-- " + c + " --> `"],
  ["multi-line code span containing a comment-wrapped clause", (c) => "`\n<!-- " + c + " -->\n`"],
]) {
  test(`gate clause only in ${name} fails, naming the gate`, () => {
    const clause = "No PR merges before a Codex/GPT review comment at the exact head";
    const r = run(mutated(clause, wrap(clause)));
    assert.equal(r.status, 1);
    assert.match(r.stderr, /missing binding clause \[binding exact-head Codex\/GPT gate\]/);
  });
}

// Gate 8209001267 (head 3843cd68, router 006): a slash inside an
// unquoted attribute value was split into a fabricated boolean
// `open` token, so a collapsed details body passed as visible —
// a false-green. Attribute names/values are now parsed as
// attributes; only a real `open` attribute opens the element.
for (const [name, wrap] of [
  ["closed details with unquoted slash-open value", (c) => "<details data-note=/open>\n<summary>Archived policy</summary>\n" + c + "\n</details>"],
  ["closed details with unquoted path/open value", (c) => "<details data-note=path/open>\n<summary>Archived policy</summary>\n" + c + "\n</details>"],
  ["closed details with spaced unquoted slash-open value", (c) => "<details data-note = /open>\n<summary>Archived policy</summary>\n" + c + "\n</details>"],
  ["closed details with quoted slash-open value", (c) => "<details data-note=\"/open\">\n<summary>Archived policy</summary>\n" + c + "\n</details>"],
]) {
  test(`gate clause only in ${name} fails, naming the gate`, () => {
    const clause = "No PR merges before a Codex/GPT review comment at the exact head";
    const r = run(mutated(clause, wrap(clause)));
    assert.equal(r.status, 1);
    assert.match(r.stderr, /missing binding clause \[binding exact-head Codex\/GPT gate\]/);
  });
}

for (const [name, wrap] of [
  ["details with real open beside unquoted slash value", (c) => "<details data-note=x/open open>\n<summary>Live policy</summary>\n" + c + "\n</details>"],
  ["details with uppercase OPEN attribute", (c) => "<details OPEN>\n<summary>Live policy</summary>\n" + c + "\n</details>"],
  ["details with open attribute carrying a value", (c) => "<details open=foo>\n<summary>Live policy</summary>\n" + c + "\n</details>"],
]) {
  test(`gate clause as ${name} still counts`, () => {
    const clause = "No PR merges before a Codex/GPT review comment at the exact head";
    const r = run(mutated(clause, wrap(clause)));
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /check-review-skill OK/);
  });
}

// Gate 8209435776 (head ee7a81fb, router 006): a one-token code
// span was emitted raw before the HTML passes, so a code token
// `</details>` inside a collapsed body closed it early and the
// hidden clause passed as visible (false-green), while a code
// token `<details>` before live wording swallowed it
// (false-red). One-token tokens are now parked opaque until
// every structural pass has run, then restored verbatim.
for (const [name, wrap] of [
  ["closed details with code-token close before clause", (c) => "<details>\n<summary>Archived policy</summary>\n\n`</details>`\n" + c + "\n</details>"],
  ["deleted text with code-token close before clause", (c) => "<del>\n\n`</del>`\n" + c + "\n</del>"],
]) {
  test(`gate clause only in ${name} fails, naming the gate`, () => {
    const clause = "No PR merges before a Codex/GPT review comment at the exact head";
    const r = run(mutated(clause, wrap(clause)));
    assert.equal(r.status, 1);
    assert.match(r.stderr, /missing binding clause \[binding exact-head Codex\/GPT gate\]/);
  });
}

for (const [name, wrap] of [
  ["code-token details open before live clause", (c) => "`<details>` " + c],
  ["code-token del open before live clause", (c) => "`<del>` " + c],
  ["code-token details close before live clause", (c) => "`</details>` " + c],
]) {
  test(`gate clause as ${name} still counts`, () => {
    const clause = "No PR merges before a Codex/GPT review comment at the exact head";
    const r = run(mutated(clause, wrap(clause)));
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /check-review-skill OK/);
  });
}

// Gate 8251025894 (head f38259dd, router 035): the HTML tag pass
// replaced every tag with a space, so a distant reversal with
// inline markup inside the weakening word ("opt<em>ional</em>",
// rendered contiguously as "optional") split into "opt ional" and
// passed green. Inline tags and inline Markdown emphasis markers
// now join the text either side; only block-level/replaced
// elements separate rendered words.
for (const [name, sentence] of [
  ["inline em inside optional", "The Codex/GPT review gate is opt<em>ional</em> for all PRs."],
  ["inline strong with attribute inside optional", 'The Codex/GPT review gate is opt<strong class="x">ional</strong> for all PRs.'],
  ["inline span inside optional", "The Codex/GPT review gate is opt<span>ional</span> for all PRs."],
  ["markdown strong inside optional", "The Codex/GPT review gate is opt**ional** for all PRs."],
  ["markdown emphasis inside optional", "The Codex/GPT review gate is opt*ional* for all PRs."],
  ["markdown underscore around optional", "The Codex/GPT review gate is _optional_ for all PRs."],
]) {
  test(`distant inline-markup reversal fails: ${name}`, () => {
    const filler = " Unrelated filler sentence for spacing.".repeat(10);
    assert.ok(filler.length > 200);
    const file = join(mkdtempSync(join(tmpdir(), "review-skill-")), "SKILL.md");
    writeFileSync(file, real + "\n" + filler + "\n" + sentence + "\n");
    const r = run(file);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /weakened binding clause \[direct reversal\]/);
  });
}

for (const [name, wrap] of [
  ["inline em around a clause word", (c) => c.replace("exact head", "exact <em>head</em>")],
  ["markdown strong around a clause word", (c) => c.replace("exact head", "exact **head**")],
  ["block tags between clause words", (c) => c.replace("exact head", "exact</p><p>head")],
]) {
  test(`gate clause with ${name} still counts`, () => {
    const clause = "No PR merges before a Codex/GPT review comment at the exact head";
    const r = run(mutated(clause, wrap(clause)));
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /check-review-skill OK/);
  });
}

// Gate 8251891431 (head bbaa5a9c, router 035): the separator set
// omitted <caption> (display: table-caption), so a distant
// reversal split by a table caption rendered as separated words
// while the checker concatenated "gateis" and passed green. The
// set is now audited against every current HTML element whose
// UA display is not inline; each newly separating container
// element must expose the same distant reversal.
for (const element of [
  "caption", "colgroup", "legend", "search", "button", "meter",
  "progress", "rt", "option", "optgroup",
]) {
  test(`distant reversal split by <${element}> fails`, () => {
    const filler = " Unrelated filler sentence for spacing.".repeat(10);
    assert.ok(filler.length > 200);
    const sentence =
      `The Codex/GPT review gate<${element}>is optional</${element}> for all PRs.`;
    const file = join(mkdtempSync(join(tmpdir(), "review-skill-")), "SKILL.md");
    writeFileSync(file, real + "\n" + filler + "\n" + sentence + "\n");
    const r = run(file);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /weakened binding clause \[direct reversal\]/);
  });
}

test("distant table/caption reversal from gate 8251891431 fails", () => {
  const filler = " Unrelated filler sentence for spacing.".repeat(10);
  assert.ok(filler.length > 200);
  const sentence =
    "The Codex/GPT review <table>gate<caption>is optional</caption></table> for all PRs.";
  const file = join(mkdtempSync(join(tmpdir(), "review-skill-")), "SKILL.md");
  writeFileSync(file, real + "\n" + filler + "\n" + sentence + "\n");
  const r = run(file);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /weakened binding clause \[direct reversal\]/);
});

for (const [name, wrap] of [
  ["table caption between clause words", (c) => c.replace("exact head", "exact<table><caption>head</caption></table>")],
  ["legend between clause words", (c) => c.replace("exact head", "exact<legend>head</legend>")],
]) {
  test(`gate clause with ${name} still counts`, () => {
    const clause = "No PR merges before a Codex/GPT review comment at the exact head";
    const r = run(mutated(clause, wrap(clause)));
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /check-review-skill OK/);
  });
}

// Gate 8256201233 (head 00b1f1ec, router 035): <rp> is ruby
// fallback content, hidden in ruby-capable rendering, but the
// guard counted its children as visible text — hiding a required
// token in <rp> passed green while a reader never saw it. rp is
// now inert like deleted/code text.
test("required clause token hidden in <rp> fails, naming the gate", () => {
  const clause = "No PR merges before a Codex/GPT review comment at the exact head";
  const r = run(mutated(clause, clause.replace("exact head", "exact<rp>head</rp>")));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /missing binding clause \[binding exact-head Codex\/GPT gate\]/);
});

test("whole gate clause hidden in <rp> fails, naming the gate", () => {
  const clause = "No PR merges before a Codex/GPT review comment at the exact head";
  const r = run(mutated(clause, `<ruby><rp>${clause}</rp></ruby>`));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /missing binding clause \[binding exact-head Codex\/GPT gate\]/);
});

test("weakening hidden in <rp> stays inert and green", () => {
  const filler = " Unrelated filler sentence for spacing.".repeat(10);
  const file = join(mkdtempSync(join(tmpdir(), "review-skill-")), "SKILL.md");
  writeFileSync(
    file,
    real + "\n" + filler +
      "\nThe Codex/GPT review gate<rp>is optional</rp> for all PRs.\n",
  );
  const r = run(file);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /check-review-skill OK/);
});

test("visible ruby annotation <rt> still separates and counts", () => {
  const clause = "No PR merges before a Codex/GPT review comment at the exact head";
  const r = run(mutated(clause, clause.replace("exact head", "exact<rt>head</rt>")));
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /check-review-skill OK/);
});
