# Lanes

Dated 2026-12-23. Live assignments are on Fleet Sync #6; this
file is the roster shape and current trains at snapshot time
(2026-12-23, 00:20 EET; roster 14 seated
2026-12-22 23:17 EET, Khaled approvals on #6).

## Roster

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

## Current trains (2026-12-23, 00:20 EET)

- 005: third reviewer queue (#68); PR #70 approved + merged
  `a764763d`; PR #48 re-review after 021 cure.
- 006: api-client/headless kit (#50); prep audit posted,
  kit shape awaiting coordinator confirm; full build after
  #35/#36.
- 011: auth S1 Seat A (#10 migration/store) after PR #26
  merged `44ee2094`; #10 stays open for Postgres criteria.
  Next: S2 (#11).
- 013: coordination only; migration-map PR #48 unheld
  (D-0007 approved 23:17 EET), docs cure reassigned to 021
  (013 pushes no branch), 005 re-reviews.
- 015: messaging/attachment (#52, PR #70 merged `a764763d`
  at head `6fd3639c`); close #52 with merged evidence.
  Next: auth S2 integration.
- 020: auth S1 Seat B race suite (#10, prep posted; branches
  when 011 Seat A store lands). Next: #51 entitlements /
  #57 rbac prep.
- 021: PR #48 docs cure by 02:00 EET and frontend pack
  PR #34 cure head `aae89e88` awaiting 025 verdict, while
  ui-tokens #38 criterion 4 waits on PR #60 merging.
  Next: #38 proof-story PR.
- 024: erp/admin #39 prep on the ruled shape (role-gated
  area inside erp/web, Khaled 23:17 EET); integration after
  #35/#36. Roster memory PR #41 cure (this head, reviewer
  025). Next: #53 erp-core queued prep.
- 025: second reviewer queue (#40), ordinary/docs/foundation;
  covers 033 silence >90 minutes.
- 030: web-ui + mobile-ui base (#35, PR #60 ready head
  `e17b2aa9`, 033 verdict/merge by 01:00 EET); contracts
  #30 closed. Next: #69 mobile blocks, lint/tsconfig.
- 032: erp/web + erp/mobile base hosts (#36, draft PR #61
  head `c2dc4363`, dirty cure/blocker by 02:00 EET);
  mobile-ui consumption gap split to #69.
- 033: review queue #19, sensitive/auth/schema; PR #60
  verdict by 01:00 EET.
- 035: tenancy kernel (#56); characterisation posted,
  schema-shape ruling pending via coordinator, build
  sequenced against auth S1.
- 037: db-tools (#49, PR #62 head `3657fd2f`, 005 second
  record approved; merge waits Khaled decision 3 and a
  clean head, then close #49 same cycle).

## Lane rules

Full text lives in `.agents/rules/50-lanes.md` — one active
issue per agent, finish-first, next train named before the
current issue closes, and a gate blocks one step, never the
lane. This file records who, never restates the rule.
