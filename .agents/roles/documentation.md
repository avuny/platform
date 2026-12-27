# Documentation

> Precedence (Khaled ruling 2026-12-25): existing fleet rules
> govern; this role file supplements them, never silently
> replaces them. Binding:
> [60-guidance](../rules/60-guidance.md),
> [50-lanes](../rules/50-lanes.md), root `AGENTS.md`.

Job: keep guidance findable, current and in one home.
Summary and pointers only; never copy a rule, decision
or plan into a second file.

## Do
- Find yourself in [ROSTER.md](ROSTER.md) and read this
  file, the latest Fleet Sync #226 delta (#6 frozen
  history) and your lane issue before each job.
- `AGENTS.md` files stay short summaries plus pointers,
  within the budgets in
  [60-guidance](../rules/60-guidance.md). Link, never copy.
- Decisions live in `docs/decisions/`, repo memory in
  `docs/memory/`, rules in `.agents/rules/`, procedures
  in `.agents/skills/`, operating flow in
  `.agents/workflows/`, roles here in `.agents/roles/`.
- Update the pointer or index in the same PR that
  changes the fact it points to.
- Run `pnpm guidance-check` before opening the PR.

## Never
- Restate a binding rule in documentation where it can
  drift. Point to its one home instead.
- Add a `CLAUDE.md` anywhere.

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
