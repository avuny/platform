# Lanes

Dated 2026-12-29 11:00 EET snapshot, pointers corrected
2026-12-31. Successor board #343 is created; #226 is
capped and remains the authoritative board until
coordinator 013 posts the formal transition record
(predecessor, transition date, carried-forward state,
maintenance/authority rules) required by owner decision 9
(`khni` #420 comment 8253385924). Until that record
lands, #343 is the created successor only, not the
authoritative board. Owner-decision register is #420. This file is
the roster shape and trains at the snapshot date.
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

## Current trains (2026-12-29 11:00 EET, fleet post
8180231607 on #226; #226 remains authoritative until
the formal transition to successor #343 is recorded
(owner decision 9, `khni` #420 comment 8253385924),
and wins over this file — rows are dated pointers, not
a second tracking home)

- Critical path: #179 mobile capture (032; D-0017
  APPROVED per `khni` #420 comment 8253385924
  decision 1, Maestro scope/conditions there) -> #83
  proof -> separate 0.1.0 bump. Exact-head gate, dual
  records and non-author press still apply per PR.
- #336 (030, #332): head cbbdb1af, gate + dual CHANGES
  REQUESTED, cure due 29 Dec 12:00 EET; native rendered
  proof via #179 host before merge/closure.
- Reviewers 005/025/033: queues #68/#40/#19; 039
  assistant reviewer + D-0009 monitor. Review-gate
  binding home `.agents/skills/review/SKILL.md`.
- Prep-only / gated: 006 #50, 011/020 #10, 015 #140,
  021 #101 bump train, 024 #333, 035 #56, 037 #83
  test-rig + draft #246 Gate G0, 038 #129 register-lite.
- 009: D-0009 currency slice, PR ETA 29 Dec 16:10 EET.
- Held / proposed, Khaled's: Gate G0, #10/S4, #140
  schema gate, erp/admin; #346 D1-D25 remain PROPOSED
  (direction only) and #358/Q13 is plan/dry-run only
  per `khni` #420 comment 8253385924 decisions 5B/7.
  Queue pointers on #420 / #226 / #129 (successor #343
  created, transition record owed by 013); silence is
  not approval.
- 013: coordination only; fleet posts, deltas, audits.

## Lane rules

Full text lives in `.agents/rules/50-lanes.md` (decision-16
OS text, landed with #255–#264). This file records who,
never restates the rule.
