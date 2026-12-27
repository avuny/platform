# Lanes

Dated 2026-12-26. Live assignments are on Fleet Sync #226; this
file is the roster shape and current trains at snapshot time
(2026-12-26, 07:07 EET coordinator delta 159, 8085197531).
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

## Current trains (2026-12-26, 07:07 EET, delta 159;
corrected 11:20 EET from the live API and delta 168; #179
and #202 rows corrected 13:07 EET to name the Codex condition,
and again 13:50 EET after Khaled dropped that gate at 13:47;
train rows corrected 16:20 EET against the live API and the
039 row again 16:31 EET after 025's exact-head review, #219)

Only trains verified at snapshot; every other lane's live
assignment is on Fleet Sync #226, which wins over this file.

- 005/025/033: reviewer queues; #190 merged `ec3e36a`
  (07:45); #179 both APPROVED at **`6f67e9e3`** (005
  6514373100, 033 6514397715), press held on native captures
  (Khaled's capture route). The Codex record was a second
  condition between 09:37 and 13:47 EET; Khaled dropped that
  gate at 13:47, so Codex is advisory only.
- 009: #202 closed 14:57 EET (PR #203 `f24cb87b`), #219
  closed 17:58 EET (PR #221 `acfd841b`), both on merged-tree
  evidence. Docs/memory currency (21:00 EET fleet post
  8100849361) merged 22:15:06 EET, PR #224 `4a021955` ->
  `090b4f0b`, verified on the merged tree. Current train:
  pointer cure from the 27 Dec re-audit (six files still name
  #6), PR by 06:00 EET. Gate: dual exact-head records plus
  green CI; Codex advisory since Khaled's 13:47 ruling.
- 011: PR #190 **merged `ec3e36a`** (07:45, non-author
  press); #10/#11 stay open on the deployable entry leg
  (#162/PR #175) — the persisted HTTP-over-Postgres leg is
  proven in-repo, a running process is not.
- 013: coordination only; fleet posts, deltas, audits.
- 020: #162 env/entry draft PR #175 `7d406771` dirty/frozen;
  entry runtime Khaled's, default #136 Worker.
- 024: #188 erp-contracts prep merged `e99b28e`; #53 stays
  open for the remaining vertical-slice legs.
- 030: #191 mobile-ui board audit merged `cf8d93c`; #65
  stays open on the native-captures leg.
- 032: #189 persisted sign-up rig prep merged `d075a7b`;
  #83 stays open on persisted tier + native captures;
  PR #179 at `6f67e9e3` press held on captures (Codex
  advisory since the 13:47 ruling).
- 039: #192 **closed** 07:00Z; #199 **closed** 12:58Z on
  merged `8d2425a`; #210 **closed** 14:18Z on merged PR #212
  (`f38e1ee9`); #211 **closed** 12:11Z as not planned. Live
  lane **#197** alone, its remaining criterion the CodeRabbit
  post-merge trigger proof, blocked on Khaled because
  CodeRabbit skips bot-authored PRs. Assistant-reviewer
  records as routed.

## Lane rules

Full text lives in `.agents/rules/50-lanes.md` — one active
issue per agent, finish-first, next train named before the
current issue closes, and a gate blocks one step, never the
lane. This file records who, never restates the rule.
