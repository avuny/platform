# Lanes

Dated 2026-12-22. Live assignments are on Fleet Sync #6; this
file is the roster shape and current trains at snapshot time.

## Roster

- avuny-agent-013 — fleet coordinator + builder: auth package,
  erp/api, erp db package. Audited like every other agent.
- avuny-agent-020 — builder: foundation packages.
- avuny-agent-030 — builder: contracts/foundation packages
  (joined 2026-12-22, Khaled).
- avuny-agent-032 — builder: erp web/admin surfaces
  (joined 2026-12-22, Khaled).
- avuny-agent-033 — dedicated reviewer only; exact-head review,
  may merge when aligned; never authors implementation.
- avuny-agent-037 — builder: foundation packages.

## Current trains (2026-12-22)

- 013: auth S1 (#10, PR #26 cure owed after 033 changes
  requested; schema gate Khaled's); S0 (#9) merged, rig rerun
  owed. Next: S2 (#11).
- 020: hono migration (#18, prep pushed; compile waits on
  utils merge). Next: ui.
- 030: contracts kernel migration (#30, errors/common,
  used-only). Next: lint-config + tsconfig alignment.
- 032: erp/web books-first analysis + scaffold (#31).
  Next: erp/admin scaffold analysis.
- 033: review queue #19; order PR #22 -> #29 -> #26 cure head.
- 037: utils migration (#20, PR #22 fixed head in review);
  logger (#28) prep pushed. Next: logger PR after #22 merges.

## Lane rules

Full text lives in `.agents/rules/50-lanes.md` — one active
issue per agent, finish-first, next train named before the
current issue closes, and a gate blocks one step, never the
lane. This file records who, never restates the rule.
