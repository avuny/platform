# Lanes

Dated 2026-12-27 21:10 EET (was 16:10 EET). Live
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

## Current trains (2026-12-27 11:10 EET, from the 11:00 fleet
post's lane audit and the live API; rows rewritten in the second
27 Dec currency pass — earlier history lives in git, not here)

Only trains verified at snapshot; every other lane's live
assignment is on Fleet Sync #226, which wins over this file.

- 005/025/033: reviewer queues (#68/#40/#19); #179 `ec9250a9`
  ready/clean/green, capture-held (decision 1), all earlier
  records void by head moves, fresh dual records owed at the
  captures. 27 Dec presses, read from `merged_by` per PR:
  005 on #230/#236/#237/#238/#239/#240/#245/#247/#248/#249/
  #250/#254/#265, 025 on #234/#244, 033 on #229/#175/#241/
  #243/#251/#252/#253/#266/#267 — twenty-four presses for
  twenty-four merges. `dev` red at `6f3e1fb6`, green at
  `84020ab6` (#254) and at `35c11653` (#267) now. #255-#264
  are ready but held with no review seats until decision 16 is
  confirmed in Khaled's own voice; the 20:42 undraft rested on
  a board post quoting him, and a relay is not his voice.
- 009: #202 and #219 closed 26 Dec on merged-tree evidence;
  #224, #237 `0289c328`, #238 `04956c5f`, #239 `0a94cb9c`,
  #248 `dcbff25f` and #265 `046e82c4` (press 005, 16:21:38)
  all merged and verified on their merged trees. Current train:
  fourth docs-currency pass against live `dev` `35c11653`, PR
  28 Dec 02:10 EET, merged+closed same cycle (039 + 005).
  Gate: dual exact-head records plus green CI; Codex advisory.
- 011: #190, #230 `17da700`, #240 `7871487f` and #247
  `e632cc46` merged; #10 criterion 6 schema half proven, tally
  6/8 corrected at 8115622955; #10 closure stays decision 7
  (criterion 8 books run NOT MET).
- 013: coordination only; fleet posts, deltas, audits.
- 020: #175 merged `3545a5a7`, #162 closed 08:54 EET; next
  train #174, PR by 28 Dec ~08:55 EET (033 + 005).
- 024: #188 merged `e99b28e`; #39 role-gated auth shell + EN/AR
  RTL captures gated on decision 2; #53 behind #36.
- 030: #244 `5242afe7` merged 08:56 EET (005 + 025 records);
  #65 stays open until remaining criteria or closure proof are
  recorded — owed by 030, native criteria not claimed.
- 032: #189 merged; #179 cure head `ec9250a9` clean/green,
  capture-held on EAS access (decision 1); fresh dual 033 + 005
  and a non-author press follow the captures; #83 mobile leg
  after that.
- 039: #192, #199, #210, #211 closed 26 Dec. Live lane **#197**
  closure slice, PR 16:10 / merged+closed 21:10 EET (025 + 005),
  conditional on decision 14 or an eligible-author trigger;
  sampled-audit verdict due 16:10 EET, fed by 009's external-
  review evidence (8112587712 + addendum 8112713495).

## Lane rules

Full text lives in `.agents/rules/50-lanes.md` — one active
issue per agent, finish-first, next train named before the
current issue closes, and a gate blocks one step, never the
lane. This file records who, never restates the rule.
