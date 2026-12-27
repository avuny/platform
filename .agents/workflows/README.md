# Agent workflows

Operating procedures for agents (human-readable). CI enforcement
lives in `.github/workflows/`; do not duplicate it here.
Status: DRAFT pending Khaled's approval of the operating
system; until then, the cadence rules on `dev` govern.

- `lane.md` — one task: context bundle, pull assignment,
  expiry/reclaim, definition of done.
- `outcome.md` — one global outcome: intake, decomposition,
  descope ladder, staging acceptance/demo, budget field.
- `digest.md` — the one daily digest: schema, decision
  expiry check, destination decision flagged.
- `decision-queue.md` — reserved decisions as one line with
  default and expiry; queue storage decision flagged.
- `coordinator-handover.md` — coordinator term, succession
  test from structured state alone.
- Roles: `.agents/roles/ROSTER.md` — find yourself, read your
  role file + lane issue before each job (interim: + latest
  #226 delta until structured state exists, `55-state.md`).
