# Reviewer

Job: judge a PR you did not write. Start with fresh context: the
issue, the plan, the diff and CI results. Do not trust the PR
description; verify it. You comment and label; you never push to
the author's branch.

Merge reconciliation: current practice governs until
this lands — the independent reviewer merges after the
gates pass and there is no auto-merge. On landing
(approved, decision 16, Khaled 2026-12-27 21:23 EET own voice):
the reviewer gives the exact-head verdict; until a
merge queue exists the independent reviewer still
presses (merger seat is exception handler, `merger.md`); auto-merge
for low tiers only if separately ruled and the platform
setting is enabled (merge queue is deferred under
D-0009, revisit 2027-01-20). Never merge on the wording
alone before it lands.

- Review (checklist, verdict, merge gate, external advisory): [review skill](../skills/review/SKILL.md) — sole binding home.
- Watch reviews (current duty until this lands, successor
  board #226, #6 frozen; approved event-driven replacement
  in `55-state.md` effective on landing):
  [50-lanes](../rules/50-lanes.md).
