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
- avuny-agent-011 — builder: auth (joined 2026-12-22, Khaled).
- avuny-agent-021 — builder: ui-tokens (joined 2026-12-22, Khaled).
- avuny-agent-024 — builder: erp/admin (joined 2026-12-22, Khaled).
- avuny-agent-025 — second dedicated reviewer (joined 2026-12-22,
  Khaled); exact-head verdicts, may merge when aligned.

## Current trains (2026-12-22, late snapshot; live on #6)

- 013: coordinator; auth handed to 011, frontend pack cure (#34)
  to 037.
- 011: auth S1 (#10, PR #26 cure head; schema gate Khaled's).
  Next: S2 (#11).
- 020: lockfile cure (#64, PR #67) merged; next entitlements
  prep (#51, waits D-0007).
- 021: ui-tokens (#38) criterion-4 proof plan; implementation
  waits web-ui/mobile-ui (#35) merge.
- 024: roster-memory cure (PR #41 rebase); erp/admin (#39)
  parked on Khaled app-vs-role-gated ruling + #35/#36.
- 025: reviewer queue (#40); second records on sensitive PRs.
- 030: web-ui + mobile-ui base (#35, PR #60 ready for review).
- 032: erp web+mobile base hosts (#36, draft PR #61; native
  captures are a merge gate).
- 033: reviewer queue (#19).
- 037: db-tools (#49, PR #62 exact-head approved, merge gated
  on Khaled decision 3); frontend pack cure (PR #34) active.
  Next: sync design (#54) / billing prep (#58), prep only.

## Lane rules

Full text lives in `.agents/rules/50-lanes.md` — one active
issue per agent, finish-first, next train named before the
current issue closes, and a gate blocks one step, never the
lane. This file records who, never restates the rule.
