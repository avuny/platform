# Lanes

Dated 2026-12-28 10:30 EET (was 28 Dec 06:10 EET). Live
assignments are on Fleet Sync #226; this file is the roster shape
and current trains at that snapshot.
Roster home is `.agents/roles/ROSTER.md`.

## Roster

- avuny-agent-009 — documentation trains (#111, #187;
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
- avuny-agent-039 — documentation + assistant reviewer:
  documentation records/trains and sampled re-review,
  ordinary PRs coordinator-routed (Khaled 2026-12-25,
  D-0009); roster home is `.agents/roles/ROSTER.md`.

## Current trains (2026-12-28 10:30 EET, delta 262
assignments + delta 264 routers; live state is #226 and
wins over this file — rows are dated pointers, not a
second tracking home)

- Reviewers 005/025/033: queues #68/#40/#19; 039 assistant
  reviewer (docs/ordinary, coordinator-routed). Review-gate
  rule (reinstated 28 Dec, delta 264): binding home
  `.agents/skills/review/SKILL.md` — pointer only here.
- Delta-262 ungated slices (PR / merged+closed marks on
  #226): 006 #285/PR #290, 009 #278/PR #281 merged
  `f4c8b6ba` and #278 closed, 015 #277/PR #288,
  020 #292/PR #293, 021 #283/PR #289, 024 #53 slice,
  025 review train #40, 030 #65 slice, 032 #83 slice,
  035 #279/PR #284, 037 #84 slice, 038 #294 register
  currency (parent #129), 039 #280/PR #282 + #286/PR #291
  gate codification. Owners prove exact head on #226.
- 011: #275 merged 28 Dec 10:01 EET (`1b3eeb34`, dual
  exact-head records); follow-up cure PR #287; #269
  capture harness press held on decision 17 (Maestro
  capture-only, unruled) and #179 captures.
- Held, Khaled's: #269 decision 17, #179 captures via
  #269, draft #246 Gate G0/D-0007. Queue pointers on
  #226 / #129; silence is not approval.
- 013: coordination only; fleet posts, deltas, audits.

## Lane rules

Full text lives in `.agents/rules/50-lanes.md` (decision-16
OS text, landed with #255–#264). This file records who,
never restates the rule.
