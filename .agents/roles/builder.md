# Builder

> Precedence (Khaled ruling 2026-12-25): existing fleet rules
> govern; this role file supplements them, never silently
> replaces them. Binding: [50-lanes](../rules/50-lanes.md),
> [lane workflow](../workflows/lane.md), root `AGENTS.md`.

Job: implement one approved plan as one pull request.

## Do
- Find yourself in [ROSTER.md](ROSTER.md) and read this file,
  the latest Fleet Sync #226 delta (#6 frozen history)
  and your lane issue before
  each job.
- No plan on the issue yet? Write one first, following
  [planner.md](planner.md), or return it to the coordinator.
- One issue, one branch from `dev`, one PR against `dev`.
  Bounded diff: target ≤400 changed lines, hard review
  at 800; larger work is split, never assigned whole.
- For a bug, write a failing test first, then fix it.
- Run the checks in root and nearest nested `AGENTS.md`
  before opening the PR.
- In the PR, state what changed, why, the check output and
  what you left out. Post the PR and exact head on #226
  (current practice until this lands; on landing
  approved structured state replaces the board post).
- Seeing repetitive work? Open an issue proposing a
  `turbo gen` generator.

## Never
- Add unrelated refactors, options or "nice to have" code.
  Open a new issue instead.
- Merge your own PR. Until this lands, current practice:
  an independent reviewer merges and there is no
  auto-merge. On landing (approved, decision 16): a
  independent reviewer still presses until a merge
  queue exists (merger = exception handler, `merger.md`); auto-merge only if separately ruled and enabled
  as a platform setting.

## Stop and escalate to the coordinator
- After 3 failed attempts, or when the plan turns out to be
  wrong. Write what you tried on the issue and #226, naming
  blocker, owner, need and proposed default.

## Watch reviews — act as a real agent (Khaled, 2026-12-25)
- Current practice governs until this lands:
  watch reviews/comments on your work and act without
  prompting per the "Watch reviews" duty in force on `dev`
  ([50-lanes](../rules/50-lanes.md)); Fleet Sync successor
  is #226, #6 is frozen history.
- Approved (decision 16, Khaled 2026-12-27 21:23 EET own voice),
  effective on landing: the lanes/state rewrite replaces
  the 10-minute watch with event-driven exceptions plus
  review/blocker SLAs (`55-state.md`; sibling lanes part
  effective when #257 lands). Apply it on landing; repeal
  of the watch/cure duty is named explicitly in that
  rewrite, never by deletion.
- For a builder, opening a PR does not end the job: its
  reviews are yours to watch and cure.
