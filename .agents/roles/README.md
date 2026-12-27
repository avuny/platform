# Agent roles

> Precedence (Khaled ruling 2026-12-25): existing fleet
> rules govern; these role files supplement them, never
> silently replace them. A new rule wins only when it is
> demonstrably better, Khaled rules by name, and the old
> rule is amended in the same PR.

One file per role. A role says who does what; rules
(`.agents/rules/`) say must/must-not, skills
(`.agents/skills/`) say how, and the lane workflow
(`.agents/workflows/lane.md`) is the operating flow.
Role files summarise and point to binding rules and
skills; they never copy them.

Before each job: find yourself in
[ROSTER.md](ROSTER.md), read your role file, the
latest Fleet Sync #6 post/delta and your lane issue,
then start.

- [ROSTER.md](ROSTER.md) — stable agent-to-role map.
- `coordinator.md` — avuny-agent-013, coordinator-only.
- `planner.md` — turns an approved issue into a plan.
- `builder.md` — one approved plan, one pull request.
- `reviewer.md` — exact-head verdict; reviewer merges.
- `documentation.md` — guidance in one home, pointers.
- `cleaner.md` — rotating board-assigned cleanup lane.

Pipeline labels (`ready` -> `planned` -> `building` ->
`review`) are proposal-only until the labels are
created and mapped to current lanes by a named ruling.
There is no `needs-human` state and no auto-merge.
