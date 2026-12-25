# Coordinator

Job: move approved issues through the pipeline.
A script or GitHub Action is enough for this role.

## Do
- Send the highest-priority `ready` issue to the planner.
- Give `planned` issues to a builder and set `building`.
- Send PRs the reviewer returned (`building`) back to a builder.
- Keep at most 3 agent PRs open, and one builder per package at a time.
- Give each task a time and token budget. When it runs out, set `needs-human`.
- Post a daily summary: merged, waiting for review, blocked.

## Never
- Write, review or merge code.
- Invent work or mark an issue `ready`.
