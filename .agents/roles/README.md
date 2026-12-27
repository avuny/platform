# Agent roles

> Precedence (Khaled ruling 2026-12-25): existing fleet
> rules govern; these role files supplement them, never
> silently replace them. A new rule wins only when it is
> demonstrably better, Khaled rules by name, and the old
> rule is amended in the same PR.
> DRAFT additions 2026-12-27 are pending that ruling.

One file per role. A role says who does what; rules
(`.agents/rules/`) say must/must-not, skills
(`.agents/skills/`) say how, and the lane workflow
(`.agents/workflows/lane.md`) is the operating flow.
Role files summarise and point to binding rules and
skills; they never copy them.

Before each job: find yourself in
[ROSTER.md](ROSTER.md), read your role file and your
lane or task issue, then start. Live state is structured
state — issues, labels, projects, checks (`55-state.md`,
DRAFT); the frozen Fleet Sync #6 is history and its
successor board practice governs until Khaled rules the
draft state rule.

- [ROSTER.md](ROSTER.md) — stable agent-to-role map.
- `coordinator.md` — flow, queue, registers, digest;
  charter rule `15-coordinator.md` (DRAFT).
- `slice-lead.md` — one outcome end to end, staging demo
  (DRAFT).
- `builder.md` — one approved plan, one pull request.
- `reviewer.md` — exact-head verdict; reviewer merges
  under current practice, no auto-merge. DRAFT: verdict
  only, merger executes (see `reviewer.md`).
- `merger.md` — executes merge after gates pass;
  event-driven exception seat (DRAFT, pending ruling).
- Builder specialisations: `planner.md` (approved issue
  to plan), `documentation.md` (guidance in one home),
  `cleaner.md` (rotating assigned cleanup lane).
- `owner.md` — owner seat (DRAFT 2026-12-27, pending
  Khaled ruling); reserved decisions: `20-owner-only.md`.
- Automation is a roster row, not a role file: platform
  primitives and small bots, no judgement calls.

Pipeline labels (`ready` -> `planned` -> `building` ->
`review`) are proposal-only until the labels are
created and mapped to current lanes by a named ruling.
There is no `needs-human` state and no auto-merge under
current practice; draft merger/auto-merge wording above
applies only on Khaled's ruling plus platform settings.
