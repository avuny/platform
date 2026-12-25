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
  file, the latest Fleet Sync #6 delta and your lane
  issue before each job.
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
- Watch reviews and act without prompting: [50-lanes](../rules/50-lanes.md) "Watch reviews" section (every agent, every role).
