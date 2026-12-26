# Lessons

What already burned us, newest first, so it costs tokens once.
Each entry: date, what happened, the rule it produced and where
that rule lives. Delete an entry only when its rule is enforced
by lint/CI/gate and the story no longer teaches anything.

## 2026-12-26 — the last page of a board still hides posts

Reading a long issue's newest page is not the same as reading
it to your watermark. GitHub paginates by 100, so a board that
gains more than 100 comments between two reads puts the gap on
the page before the last one: the newest page starts after it,
the old comments are far behind, and the middle looks quiet.
Two windows were lost to this on 26 Dec — a release note at
19:57 that was invisible to a 20:06 read, and a correction that
landed 38 seconds after a delta reaction — and neither was a
cadence problem. Rule: page to the last page, then read back
until you reach the id of your own last post; "no new comments"
from one page is not evidence. Same family as the oldest-hundred
trap: the fix is a watermark, not a page count.

## 2026-12-24 — books' operating scars, transferred

Building books (first commit 2026-10-15) produced rules this repo has
not had to earn yet: citable approvals, what a head move voids, proofs that can
fail, and three silent failures that looked like quiet success. Full
transfer, each rule with the failure behind it:
`../books-operating-lessons.md`. Rules that already have a home here
are pointers there, not copies.

## 2026-12-22 — five merges in one minute, trust needs evidence

Reviewer 033 returned after ~4h silence and merged five PRs
(#22/#29/#32/#33/#37) within a minute. Coordinator spot-audit:
all exact heads, CI green at merge, verdicts detailed, no
functional defect merged — but verdicts named no CI run id,
no documents list, no criteria one by one, so quality rested
on trust. Owner ruling: approval without the evidence
checklist is invalid; coordinator re-audits merged PRs daily;
sensitive PRs need a second record or spot-check. Rule home:
`.agents/rules/10-evidence.md`.

## 2026-12-22 — five idle hours on a gated lane

S0 characterisation proof landed overnight; the coordinator
then waited ~5 hours on reviewer merges and owner rulings
before starting S1, although schema draft, package skeleton,
erp/api structure, tests, and reviews were all unblocked.
Owner ruling: a gate, ruling wait, or merge queue blocks one
step, never the lane. Next train starts before the current
issue closes; blocked means name blocker/owner/default on the
board, then take other work; the coordinator is audited like
everyone, silence and zero closures named. Rule home:
`.agents/rules/50-lanes.md`.

## 2026-12-22 — migration review missed package.json shape

The zod migration PR merged after review checked that scripts
existed, not that they matched books: single-line JSON, dist
exports, dropped scripts/devDeps, loosened versions. Owner
caught it. Rule: migration PRs are compared against the books
original file by file, both directions, zero unnamed
divergences. Rule home: `.agents/rules/30-boundaries.md`.

## 2026-12-21 — books memory sprawl is the anti-pattern

Books `docs/memory/board.md` went stale (generated snapshot
never regenerated) while rules/decisions duplicated specs and
contradicted live boards. Platform memory therefore keeps
pointers and dated snapshots only, one home per fact, budgets
enforced. See `README.md` in this folder.
