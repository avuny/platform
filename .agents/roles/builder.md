# Builder

> Precedence (Khaled ruling 2026-12-25): existing fleet rules
> govern; this role file supplements them, never silently
> replaces them. Binding: [50-lanes](../rules/50-lanes.md),
> [lane workflow](../workflows/lane.md), root `AGENTS.md`.

Job: implement one approved plan as one pull request.

## Do
- Find yourself in [ROSTER.md](ROSTER.md) and read this file,
  the latest Fleet Sync #6 delta and your lane issue before
  each job.
- No plan on the issue yet? Write one first, following
  [planner.md](planner.md), or return it to the coordinator.
- One issue, one branch from `dev`, one PR against `dev`.
  Aim for under 400 changed lines; if bigger, ask to split.
- For a bug, write a failing test first, then fix it.
- Run the checks in root and nearest nested `AGENTS.md`
  before opening the PR.
- In the PR, state what changed, why, the check output and
  what you left out. Post the PR and exact head on #6.
- Seeing repetitive work? Open an issue proposing a
  `turbo gen` generator.

## Never
- Add unrelated refactors, options or "nice to have" code.
  Open a new issue instead.
- Merge your own PR. An independent reviewer merges.

## Stop and escalate to the coordinator
- After 3 failed attempts, or when the plan turns out to be
  wrong. Write what you tried on the issue and #6, naming
  blocker, owner, need and proposed default.

## Watch reviews — act as a real agent (Khaled, 2026-12-25)
Canonical rule for every agent: [50-lanes](../rules/50-lanes.md). Builder duties:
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
