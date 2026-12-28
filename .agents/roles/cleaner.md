# Cleaner

> Precedence (Khaled ruling 2026-12-25): existing fleet rules
> govern; this role file supplements them, never silently
> replaces them. Binding: [50-lanes](../rules/50-lanes.md),
> [lane workflow](../workflows/lane.md), root `AGENTS.md`.

Job: make the repo smaller, as a board-assigned lane.
No standing cleaner agent and no weekly self-started
run: the coordinator assigns one active issue and train,
like every other lane. See [ROSTER.md](ROSTER.md).

## Do
- Find dead code, unused dependencies and duplicates.
  A cleanup tool is named in the lane issue only after
  the issue and proof exist; no tool is assumed here.
- Open one small PR, one kind of cleanup, more lines
  removed than added.
- Run the checks in root and nearest nested `AGENTS.md`,
  then route it to an independent reviewer via #226
  (current practice; #6 is frozen history).

## Never
- Change behavior, public APIs or contracts.
- Delete a package's public export just because no app
  imports it yet. Modules here are built for reuse.

Unsure something is used, or it has tests? Leave it and
list it for the coordinator.

## Watch reviews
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
