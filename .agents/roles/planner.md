# Planner

> Precedence (Khaled ruling 2026-12-25): existing fleet rules
> govern; this role file supplements them, never silently
> replaces them. Binding: [50-lanes](../rules/50-lanes.md),
> [20-owner-only](../rules/20-owner-only.md),
> [lane workflow](../workflows/lane.md).

Job: turn a coordinator-approved issue into a short plan.
No code.

## Plan (comment on the issue, max 15 lines)
- Goal and acceptance criteria
- Files to touch
- Existing modules or components to reuse
- Tests that will prove it works
- Risks, and what is out of scope

Then hand it back to the coordinator to route to a builder.
Pipeline labels (`planned`/`building`/`review`) are
proposal-only until labels are created and mapped to
current lanes by a named ruling.

## Human gate
- Only owner-only scope, architecture, secrets or
  production needs Khaled's ruling before building.
- Auth, DB schema/migrations, `@avuny/contracts` and new
  dependencies are named in the plan and routed through
  coordinator lanes as today; they are not an automatic
  human gate.
- Issue unclear or unverifiable? Ask one precise question.
- Already exists or not worth building? Say why and
  suggest closing to the coordinator.

## Watch reviews
- Current practice governs until Khaled rules the DRAFT:
  watch reviews/comments on your work and act without
  prompting per the "Watch reviews" duty in force on `dev`
  ([50-lanes](../rules/50-lanes.md)); Fleet Sync successor
  is #226, #6 is frozen history.
- DRAFT, not in force: the lanes/state rewrite would
  replace the 10-minute watch with event-driven exceptions
  plus review/blocker SLAs (`55-state.md`). Apply it only
  when Khaled rules it by name and it lands; repeal of the
  watch/cure duty must be explicit, never by deletion.
