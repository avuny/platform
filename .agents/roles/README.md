# Agent roles

One file per role in the issue pipeline. A role says who does
what; rules (`.agents/rules/`) say must/must-not, skills
(`.agents/skills/`) say how, and the lane workflow
(`.agents/workflows/lane.md`) is the operating flow.

- `coordinator.md` — moves approved issues through the pipeline.
- `planner.md` — turns a `ready` issue into a short plan, no code.
- `builder.md` — implements one approved plan as one pull request.
- `reviewer.md` — judges a PR it did not write; comments and labels.
- `cleaner.md` — weekly, one small PR that makes the repo smaller.

Pipeline labels: `ready` -> `planned` -> `building` -> `review`,
with `needs-human` as the stop state from any stage.
