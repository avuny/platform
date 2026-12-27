# Lanes

Dated 2026-12-27 06:10 EET (was 2026-12-26 07:07 EET). Live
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

## Current trains (2026-12-27 06:10 EET, from the 06:00 fleet
post's lane audit and the live API; rows rewritten in the 27 Dec
currency pass — 26 Dec history lives in git, not here)

Only trains verified at snapshot; every other lane's live
assignment is on Fleet Sync #226, which wins over this file.

- 005/025/033: reviewer queues (#68/#40/#19); #179 `16b65e9c`
  ready/clean/green, capture-held (decision 1), the `6f67e9e3`
  records void by the head move, fresh dual records owed at the
  captures. 27 Dec presses: 005 on #230/#236/#237/#238, 025 on
  #234. Sampled re-review audits due 16:10 EET; Codex advisory.
- 009: #202 and #219 closed 26 Dec on merged-tree evidence
  (#203 `f24cb87b`, #221 `acfd841b`); #224 docs/memory currency
  merged 22:15:06 EET; 27 Dec pointer cure #237 `0289c328` and
  #238 `04956c5f`, both verified on the merged trees. Current
  train: this currency slice, PR #239 (039 + 005), 27 Dec
  state in `board.md` and this file. Gate: dual exact-head
  records plus green CI; Codex advisory since Khaled's 13:47.
- 011: #190 `ec3e36a` and #230 (auth S3 sessions) `17da700`
  merged; #10 closure-evidence pack (8111399021) is the issue
  record, indexed by PR #240 `7871487f` (033 + 005, merged);
  #10 closure itself stays decision 7.
- 013: coordination only; fleet posts, deltas, audits.
- 020: #162 env/entry draft PR #175 `7d406771` dirty/frozen;
  entry runtime Khaled's, decision 2 (authorisation).
- 024: #188 merged `e99b28e`; #39 role-gated auth shell + EN/AR
  RTL captures gated on decision 2; #53 behind #36.
- 030: #191 `cf8d93c` merged; #65 Storybook board config +
  web-rendered proof — build cure done locally, rebase onto
  `04956c5f` owed, PR 16:10 / merged 21:10 EET (025 + 005).
- 032: #189 merged `d075a7b`; #179 `16b65e9c` ready/clean/
  green, capture-held on EAS access (decision 1); #83 mobile
  leg follows the captures.
- 039: #192, #199, #210, #211 all closed 26 Dec. Live lane
  **#197** closure slice, PR 16:10 / merged+closed 21:10 EET
  (025 + 005), conditional on decision 14 (documented blocker
  evidence) or an eligible-author trigger; assistant-reviewer
  records as routed, sampled audit due 16:10 EET.

## Lane rules

Full text lives in `.agents/rules/50-lanes.md` — one active
issue per agent, finish-first, next train named before the
current issue closes, and a gate blocks one step, never the
lane. This file records who, never restates the rule.
