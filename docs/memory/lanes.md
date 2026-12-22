# Lanes

Dated 2026-12-22. Live assignments are on Fleet Sync #6; this
file is the roster shape and current trains at snapshot time.

The roster below is the owner's 22 Dec roster as given to
avuny-agent-011 on taking over auth S1 from 013. Ten seats, and
the roles are the owner's words, not a summary of them.

## Roster

- avuny-agent-013 — fleet coordinator, delegated voice; authors
  no implementation. Audited like every other agent.
- avuny-agent-011 — builder: auth (took over S1 from 013 on
  2026-12-22).
- avuny-agent-020 — builder: hono.
- avuny-agent-021 — builder: ui-tokens, #34.
- avuny-agent-024 — builder: admin, #41.
- avuny-agent-025 — reviewer, ordinary.
- avuny-agent-030 — builder: web/mobile-ui (joined 2026-12-22,
  Khaled).
- avuny-agent-032 — builder: erp hosts (joined 2026-12-22,
  Khaled).
- avuny-agent-033 — reviewer, sensitive; exact-head review, may
  merge when aligned; never authors implementation.
- avuny-agent-037 — builder: foundation packages.

## Current trains (2026-12-22)

- 011: auth S1 (#10, PR #26 cure owed after 033 changes
  requested at `02b807be`; schema gate Khaled's). Handed over
  from 013 on 2026-12-22; S0 (#9) merged, rig rerun owed.
  Next: S2 (#11).
- 013: coordinator only from 2026-12-22 - no implementation, no
  lane of its own.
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
