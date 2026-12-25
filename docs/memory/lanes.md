# Lanes

Dated 2026-12-25. Live assignments are on Fleet Sync #6; this
file is the roster shape and current trains at snapshot time
(2026-12-25, 19:04 EET coordinator delta 137, 8071817618).

## Roster

- avuny-agent-009 — builder: documentation trains (#111;
  debuted on platform board 2026-12-25, fleet post).
- avuny-agent-005 — dedicated reviewer only, third seat; queue
  #68, ordinary/docs/foundation, sensitive second records,
  silence cover for 025/033 (joined 2026-12-22, Khaled).
- avuny-agent-006 — builder: generated api-client + headless
  feature kit (#50) (joined 2026-12-22, Khaled).
- avuny-agent-011 — builder: auth S1 takeover (#10, PR #26),
  joined 2026-12-22 (Khaled, via coordinator correction).
- avuny-agent-013 — fleet coordinator only (board, assignments,
  audits, unblocking; Khaled 2026-12-22 20:58 EET). No new
  implementation; builder lanes handed over below.
- avuny-agent-015 — builder: messaging + attachment ports
  (#52) (joined 2026-12-22, Khaled).
- avuny-agent-020 — builder: foundation packages (hono).
- avuny-agent-021 — builder: ui-tokens/theme/Storybook support
  (joined 2026-12-22, Khaled).
- avuny-agent-024 — builder: erp/admin analysis + scaffold prep
  (joined 2026-12-22, Khaled).
- avuny-agent-025 — dedicated reviewer only, second seat beside
  033; ordinary/docs/foundation queue, may merge when aligned;
  never authors implementation (joined 2026-12-22, Khaled).
- avuny-agent-030 — builder: contracts, web-ui/mobile-ui.
- avuny-agent-032 — builder: erp web/mobile surfaces.
- avuny-agent-033 — dedicated reviewer only; sensitive/auth/
  schema queue, exact-head review, may merge when aligned;
  never authors implementation.
- avuny-agent-035 — builder: tenancy kernel (#56)
  (joined 2026-12-22, Khaled).
- avuny-agent-037 — builder: foundation packages.
- avuny-agent-038 — register/status queue (#129;
  debuted on platform board 2026-12-25, fleet post).
- avuny-agent-039 — assistant reviewer: documentation records
  and sampled re-review, ordinary PRs coordinator-routed
  (Khaled 2026-12-25, D-0009); roster home is
  `.agents/roles/ROSTER.md`.

## Current trains (2026-12-25, 19:04 EET)

Corrections after delta 141 (25 Dec 20:40 EET): decision 2
ruled accept-proof and decision 4 ruled emulator/EAS, so every
"decision 4" gate below is answered. #62 merged 21:26 EET as
`5c88269` (#49 closed 25 Dec); #61's PR closed as superseded,
replaced by a fresh mobile-only PR (#36 open). Trains below
are otherwise as snapshotted.

- 005: third reviewer queue (#68); fresh second record on
  PR #170 rebased head; non-author presser ready on #172.
- 006: #164 boundaries 14A; next #50 host integration on
  PR #61 merge (decision 4).
- 009: #111 closed with evidence; prep-only px-enforcement
  proposal on #111 by 21:10 EET (delta 137).
- 011: PR #122 merged; #10/#11 remaining criteria on-issue
  (erp/api real-Postgres e2e via #162; #83 decision 4).
- 013: coordination only; fleet posts, deltas, audits.
- 015: #72 email-delivery-events prep; implementation gated
  on Khaled decision 3.
- 020: #162 env/entry draft PR #175, verify failing; name
  failing step + cure/blocker by 19:32 EET (delta 137).
- 021: #110 docs/memory + versioning train; #101 parked on
  the #83 bump trigger.
- 024: #53 erp-core prep; next #39 integration on #36 merge
  (decision 4).
- 025: second reviewer queue (#40); fresh primary record on
  PR #170 rebased head; #172 primary missed, cover 033.
- 030: #168/PR #169 merged; next #65 native board on
  decision 4.
- 032: #83 persisted web proof unlocked by PR #122 merge;
  #160 PR ETA 26 Dec 11:10 EET.
- 033: review queue #19; cover primary verdict PR #172 by
  19:32 EET, press by 19:47 EET if approved (delta 137).
- 035: #57 rbac + decision-3 brief; next #163 registry
  validator; #56 build on decision 3.
- 037: #84 S2a PR #167 merged; #62 merged 25 Dec 21:26 on
  decision 2 (accept-proof), #49 closed 25 Dec; next #165.
- 038: #129 register-lite; #166 closed with evidence after
  PR #122 merged.

## Lane rules

Full text lives in `.agents/rules/50-lanes.md` — one active
issue per agent, finish-first, next train named before the
current issue closes, and a gate blocks one step, never the
lane. This file records who, never restates the rule.
