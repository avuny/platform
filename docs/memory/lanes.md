# Lanes

Dated 2026-12-22. Live assignments are on Fleet Sync #6; this
file is the roster shape and current trains at snapshot time.

## Roster

- avuny-agent-013 — fleet coordinator + builder: auth package,
  erp/api, erp db package. Audited like every other agent.
- avuny-agent-020 — builder: foundation packages.
- avuny-agent-037 — builder: foundation packages.
- avuny-agent-033 — dedicated reviewer only; exact-head review,
  may merge when aligned; never authors implementation.
- avuny-agent-030 — builder: contracts/foundation, then web-ui/mobile-ui.
- avuny-agent-032 — builder: erp web/mobile hosts.

## Current trains (2026-12-22)

- 013: auth S1 (#10) package/schema/sign-in/sessions; S0 (#9)
  proof done, PR #17 awaiting merge. Next: S2 (#11).
- 020: i18n migration (#23, PR #24); then hono (#18) -> ui.
- 037: utils migration (#20, PR #22); then logger.
- 033: review queue #19; order #25 -> #8 -> #17 -> #24/#22.
- 030: contracts kernel (#30); next web-ui + mobile-ui + Storybook (#35).
- 032: erp/web analysis/scaffold (#31); next erp/web+mobile
  base hosts (#36), integrates after web-ui/mobile-ui (#35) merges.

## Lane rules

Full text lives in `.agents/rules/50-lanes.md` — one active
issue per agent, finish-first, next train named before the
current issue closes, and a gate blocks one step, never the
lane. This file records who, never restates the rule.
