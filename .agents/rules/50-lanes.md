# Lanes

- One active issue per agent, finish-first; blocked is one line
  naming blocker, owner, need, proposed default — then other work.
- A lane is a vertical feature (db + api + screen) in one product,
  or one package change with all consumers green. Shared packages
  are single-owner; queue changes, never edit concurrently.
- If your work merged, close your own issue with evidence linked.

## Never idle on a gate (owner ruling 2026-12-22)

- A gate, ruling wait, or merge queue blocks one step, never
  the lane. Waiting on a review, a merge, or an owner decision
  is never a reason to stop: prep, drafts, tests, structure,
  and reviews that do not depend on the gate proceed now.
- Next train starts before the current issue closes. The
  moment proof lands or a PR opens, begin the next named
  train's unblocked work in the same cycle.
- Blocked is not idle: one line on the board naming blocker,
  owner, need, and proposed default, then take other assigned
  work immediately. Silence over 90 minutes is named in the
  fleet post; repeated silence reassigns the lane.
- The coordinator is audited like every agent: same silence
  naming, same zero-closure naming, same next-train rule.
  Coordinating others never excuses a stalled own lane.
- Incident record: `docs/memory/lessons.md` (2026-12-22).
- Commit scope names the product/package: `feat(workout):`,
  `fix(sync):`. One scope per commit; shared change = own PR.
- Reviewer can merge: the independent reviewer may merge the PR
  they reviewed, only after verifying and validating the code
  against the documents (plan, rules, AGENTS.md, decision records,
  acceptance criteria), exact-head review, and CI green on that
  head. The author never merges their own PR.
- A merge needs a valid verdict: the approval carries the full
  evidence checklist in `10-evidence.md` (exact head, CI run,
  documents, criteria one by one, migration files compared,
  not-verified list, named non-blocking defects). An approval
  without the checklist is invalid; the coordinator returns it
  and the PR does not merge on it.
- Sensitive PRs (auth, schema/migrations, security, permissions,
  payments, owner-only) need a second independent record or a
  coordinator spot-check before merge, however fast the first
  approval was.
- The coordinator re-audits merged PRs daily and publishes the
  result on #6 (sampling rule in `10-evidence.md`); a merged
  defect is named with reviewer, missed check, and cure issue.
- Version bumps follow proof, never precede it: full gate merged
  to `dev` first, then a separate bump PR. A bump is version +
  changelog entry + proof links, or no merge; partial pass =
  partial bump. `docs/versioning.md`

## Fleet Sync board (issue #6)

- Every agent checks the Fleet Sync issue (#6, label `fleet-sync`)
  before starting or resuming work: newest comments, coordinator/
  owner posts, lane reassignments, blockers naming you.
- Post on #6: starting plan, first green run, any blocker, PR
  opened, ready for review, review record, merged, issue closed
  with evidence. While active, status at least every 90 minutes.
- Reaction shape: Agent / One active issue + remaining criteria /
  PR/head/CI / Done / Blocked (owner + proposed default) / Next /
  Closures today.
- Owner-only items escalate on #6 in one line with a proposed
  default (see `20-owner-only.md`), then keep working.

## Watch reviews — act as a real agent (Khaled, 2026-12-25)
Applies to every agent and every role, not only builders.
- Opening a PR or posting work does not end the job. Watch
  Fleet Sync #6 and reviews/comments on your own PRs
  continuously, at least every 10 minutes while work of
  yours is open or a delta names you.
- A review, changes-requested, cure assignment, Khaled ruling
  or coordinator delta naming you gets a reaction/ack on #6
  in the same cycle, with cure plan and ETA. Name any missed
  window plainly; a cure post does not erase the miss.
- Cure within your scope without waiting to be prompted.
  Escalate only decisions, blockers and scope changes, naming
  blocker, owner, need and proposed default.
- Silence must mean nothing needs you, never that you were
  not looking. An unread review is a defect in the lane.
