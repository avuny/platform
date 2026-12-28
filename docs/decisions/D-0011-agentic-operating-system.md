# D-0011 — Agentic operating system

- **Question:** adopt the agentic operating system
  (outcome gating, risk-tiered review, structured state,
  decision register, staging definition of done) as the
  platform's target state, superseding the cadence/dual-
  record regime where named below?
- **Options:** (a) adopt as designed, effective on landing
  in declared order; (b) adopt piecemeal mechanism by
  mechanism (slower, homes contradict each other meanwhile);
  (c) do nothing — keep fleet-post cadence, dual records on
  every PR, board-as-state (the census below is the cost).
- **Ruling:** adopt (a). Each mechanism has exactly one
  home (table below); repeals/conflicts ruled in
  "Conflicts and repeals"; settings-only items remain owner
  actions, not claimed applied.
- **Ruler:** Khaled (owner-reserved: gate overrides,
  coordinator charter).
- **Date:** 2026-12-27 21:23 EET, Khaled own voice
  (decision 16, board #226 delta 237, 8128534500). The
  20:40 EET relay ("I approve the OS") is history, not the
  ruling of record.
- **Status:** accepted; effective on OS landing (the
  #255–#264 train in declared order), not on this PR alone.
- **Expiry / review trigger:** review at the D-0009
  risk-tiering revisit (2027-01-02, queue evidence), the
  merge-queue revisit (2027-01-20), and the CODEOWNERS
  revisit (2027-02-01); earlier if staging (U-5) lands or
  a mechanism's anti-over-engineering test fails.
- **Supersedes:** D-0009 partially — only its rejection of
  risk-tiering review to one record ("dual records stay")
  and the no-auto-merge gate for T0. Every other D-0009
  clause stands (see "Not repealed" below); D-0009 gains a
  matching `Superseded-by:` line in this PR and its status
  stays accepted for the clauses that stand.

Source: coordinator-rule plan (agentic repository operating
system, normative target-state design, approved by the
owner), census of avuny/platform 21–27 Dec 2026.

## Context

The plan's census: 126 merged PRs in 7 days with 1
user-facing feature; 2,887 board comments (63% of repo
comments); mean 4.3 review records per PR; `main` still the
initial commit, `dev` 337+ ahead, 0 deployments; `dev` and
`main` both unprotected when verified live 27 Dec. Design
constraints drawn from it: intake must be outcome-gated,
narration does not scale, review depth must be risk-tiered,
done must terminate at staging, and convention-only gates do
not exist.

Evidence corrected against `dev` at 84020ab (the census
base; the train has since landed #255–#259 on dev
`c0e964a3`), superseding the
plan's §1.1/Appendix C counts: the rule system on `dev` is
8 files, 297 lines under `.agents/rules/` (not 9 files, 472
lines), and landed decisions are D-0001…D-0009 (not
D-0001…D-0010). D-0010 is reserved by PR #246 (seed-vs-admin
configuration rule) and is not on `dev`; this record is
therefore D-0011. Census figures above are the plan's, not
re-verified here.

## Decision summary

Adopted: the operating system as target state, approved by
Khaled own voice 2026-12-27 21:23 EET (decision 16),
effective on OS landing (#255–#259 merged; #260–#264
remaining in order): one global
outcome, pull assignment with WIP limits and parking,
structured state over comments, event-driven exceptions with
one daily digest, risk-tiered review, staging definition of
done with labelled evidence levels, a decision register, and
the anti-over-engineering test for every mechanism. Each
mechanism has exactly one home; homes link, never copy.

| Mechanism | Home |
|---|---|
| Outcome gating, anti-metrics ban, platform order | `.agents/rules/05-outcome.md` (branch `bot-037/os-rules-roles`) |
| Identity per seat, identity-exception abolition | `.agents/rules/00-identity.md` (os-rules-roles) |
| Evidence levels, staging definition of done | `.agents/rules/10-evidence.md` (os-rules-roles) |
| Coordinator charter (App A), term, span | `.agents/rules/15-coordinator.md` (os-rules-roles) |
| Owner reserved decisions | `.agents/rules/20-owner-only.md` (branch `bot-037/os-owner`) |
| Security rules | `.agents/rules/25-security.md` (os-rules-roles) |
| Lanes, WIP limits, parking, cadence repeal | `.agents/rules/50-lanes.md` (branch `bot-037/os-lanes`) |
| Structured state, blockers P0–P3, abolitions | `.agents/rules/55-state.md` (os-rules-roles) |
| Guidance budgets, anti-over-engineering, lifecycle | `.agents/rules/60-guidance.md` (os-rules-roles) |
| Roles and seats map | `.agents/roles/ROSTER.md` + `.agents/roles/README.md` (os-rules-roles/os-owner) |
| Owner seat | `.agents/roles/owner.md` (os-owner) |
| Coordinator seat | `.agents/roles/coordinator.md` (os-rules-roles) |
| Slice-lead seat | `.agents/roles/slice-lead.md` (os-rules-roles) |
| Merger seat | `.agents/roles/merger.md` (os-rules-roles) |
| Builder specialisations (planner/documentation/cleaner) | `.agents/roles/planner.md`, `documentation.md`, `cleaner.md` (existing files; mapping in ROSTER/README, os-rules-roles) |
| Automation seat | roster row only, no role file (ROSTER.md, os-rules-roles); runbook below |
| Review tiers T0–T3, exact-head and author rules | [`.agents/skills/review/SKILL.md`](../../.agents/skills/review/SKILL.md) §9 — sole binding home for review (branch `bot-037/os-gates`; approved tiers supersede D-0009's risk-tiering rejection — see Conflicts and repeals) |
| Outcome workflow | `.agents/workflows/outcome.md` (branch `bot-037/os-workflows`) |
| Lane workflow | `.agents/workflows/lane.md` (os-workflows) |
| Daily digest workflow + schema | `.agents/workflows/digest.md` (os-workflows) |
| Decision-queue workflow | `.agents/workflows/decision-queue.md` (os-workflows) |
| Coordinator handover workflow | `.agents/workflows/coordinator-handover.md` (os-workflows) |
| Workflows index | `.agents/workflows/README.md` (os-workflows) |
| Outcome intake (capability, staging acceptance, date, kill/descope, budget) | `.github/ISSUE_TEMPLATE/outcome.md` (branch `bot-037/os-templates`) |
| Lane intake (criterion, locks, context bundle, expiry, duplicate check) | `.github/ISSUE_TEMPLATE/lane.md` (os-templates) |
| PR purpose line, tier, exact head, evidence level, deletion named | `.github/pull_request_template.md` (os-templates) |
| Path ownership and its defect rule | [`.github/CODEOWNERS`](../../.github/CODEOWNERS) (os-gates) |
| Required CI checks, merge-queue deferral, settings checklist | `docs/quality-gates.md` (os-gates) |
| Failure modes (§12) | `docs/runbooks/failure-modes.md` (branch `bot-037/os-runbooks`) |
| Automation table, triggers, degradation (§10) | `docs/runbooks/automation.md` (os-runbooks) |
| Branch protection + 9 settings-only items | `docs/runbooks/branch-protection.md` (os-runbooks) |
| Metrics definitions, API sources, anti-metrics (§11) | `docs/metrics/README.md` (branch `bot-037/os-metrics`) |
| Plan: evidence, scaling, gaps, sequence, traceability ledger | `docs/plans/operating-system-2026-12-27.md` (branch `bot-037/os-plan`) |
| Decision register format, defaults, relay, expiry, supersedes | [`README.md`](README.md) in this directory |
| This adoption record | this file |

Landing status at this cure: #255–#259 homes are on `dev`
(`c0e964a3`); #260–#264 homes are still on their named
branches, so until each merges its path names are the
agreed homes, not yet files on `dev`. This table is the
complete home list for mechanisms this operating system
creates or moves; pre-existing homes it does not move
(rules `30-boundaries`, `40-theme`, `70-frontend`; roles
builder/reviewer) stay where they are and are not rows.

Merge order (declared, not machine-enforced —
guidance-check does not catch backtick path references):
#256 and #257 before #255 (landed in that order; #257
first because dev `50-lanes.md` named frozen Fleet Sync
#6 while #255's review skill names #226, and #255's roster
references `.agents/roles/owner.md`, which only #256
supplies), then #258, #259 (both merged), then #260–#264
sequentially, each restacked over the new `dev` with fresh
dual records. The operating system is effective on that
landing completing, not on any single PR.

Declared overlap/restack dependencies (second to land
restacks over the first; fresh records on the new head):
review skill `.agents/skills/review/SKILL.md` modified by
#255 and #260; workflows index `.agents/workflows/README.md`
by #255 and #258; `.agents/roles/ROSTER.md` by #255 and
#256; root `AGENTS.md` by #255, #256 and #257. Draft #246
(Gate G0, D-0010) also modifies `docs/decisions/INDEX.md`
and carries U-14's `35-configuration.md`: #246 is not in
this train and its landing is Khaled's Gate G0 call;
whichever of #246 / this record lands second restacks,
regenerates INDEX, and re-verifies D-0010/D-0011 numbering
— neither may silently overwrite the other's index line.

## Conflicts and repeals

Khaled's approval (decision 16, own voice 2026-12-27
21:23 EET) rules on each conflict as follows; the repeals
take effect on OS landing (#255–#259 merged, #260–#264
remaining in order).

- **Dual record / no auto-merge vs T0–T1.** Resolved by
  approval: the T0 auto-merge / T1 single-record tier table
  in the review skill is approved and supersedes D-0009's
  rejection of risk-tiering docs to one review (revisit
  2027-01-02), effective on landing; dual records remain
  required at T2/T3. Until landing, dual records on every PR
  and no auto-merge remain binding. Enabling the auto-merge
  setting is an owner settings action for Khaled (below);
  approval does not claim the setting is already enabled.
- **Narration cadence vs event-driven state.** Fleet posts,
  reaction windows, and heartbeat obligations in the lanes
  rule conflict with parking and exception-only notification.
  Repealing them — including parked agents' heartbeat
  obligations — repealed by Khaled's approval, effective on
  landing; until landing the cadence stands.
- **Coordinator identity.** Coordinator posting under the
  owner login conflicts with one bot identity per seat.
  Provisioning the coordinator bot is settings-only (below).
- **Board as state.** Status living in board comments
  conflicts with structured state in issues, labels, checks,
  and registers; board successor/freeze procedure is replaced
  on landing.
- **Press/hold merge decisions** are replaced by gates plus
  merge queue only when the queue exists (deferred, below).
- **Identity-exception labels** are abolished as routine on
  landing; every action is attributable to a seat.
- **Prep/speculative inventory** without a consumer and an
  expiry date stops entering the queue on landing.
- **Not repealed:** D-0009 stands where this record does not
  name a conflict — settings-first sequencing, CODEOWNERS-
  required review deferred to 2027-02-01 or an org with
  teams, merge queue deferred to 2027-01-20, assignees/
  project-board state machine rejected, promotion to `main`
  only by Khaled's explicit approval at the time.

## Settings-only

These cannot land from a branch. Owner: Khaled. Each is
verified through the API after applying; described but
unverified means not yet enforced. Checklist and verify
calls: `docs/quality-gates.md` (sibling PR).

- Branch protection / rulesets on `dev`, then `main`: PR
  required, no direct or force push, Khaled emergency bypass.
- Required status checks: `verify` and
  `Postgres (migrate + db tests)`.
- Dismiss stale reviews on new head. Required approvals:
  mechanical floor **0 — do not set 2** (GitHub's count
  cannot vary by tier; a flat 2 would make T0/T1
  unmergeable and silently re-impose the superseded gate).
  The review-skill §9 tier records are the gate; checklist
  and verify calls in `docs/quality-gates.md` (#260). If
  Khaled rules a mechanical 2, T0/T1 suspend pending that
  ruling redefining them.
- Auto-merge approved for T0, but the setting remains off
  until Khaled enables it as an owner settings action and
  the enabled state is API-verified; merge queue off until
  the D-0009 deferral revisit.
- Bot identity per seat, including the coordinator. Labels
  as state vocabulary only as D-0009 allows: assignees +
  project-board state machine were rejected by D-0009 (bots
  cannot be assignees), revisit 2027-01-09 — this record does
  not repeal that rejection.

## Unmapped U-items (U-1…U-14)

The plan's unmapped register, complete. Each item waits for
its named ruling or trigger rather than landing as process
ahead of need. U-6 and U-8 are resolved on sibling branches
and ratified by Khaled's approval, effective on landing;
the rest remain open.

- **U-1 — CODEOWNERS vs bot seats.** Fleet seats are GitHub
  App bots, not users or teams, so they cannot be named as
  code owners or satisfy CODEOWNERS-required review. The
  CODEOWNERS file (os-gates) routes to @avuny as placeholder
  and records the limitation; CODEOWNERS-required review
  stays off, deferred by D-0009 to 2027-02-01 or an org with
  teams. Decide: teams per seat, human seat-holders, or
  label/bot routing with CODEOWNERS as ownership record only.
- **U-2 — Lock register storage:** label-per-surface,
  committed file, or bot state — unnamed. A committed file
  merge-conflicts on itself. Trigger: first shared-file
  collision.
- **U-3 — Decision-queue storage:** permanent home unnamed
  (issue, project, or register file). Interim home ruled in
  the os-workflows workflow (#258): one labelled issue per
  entry (`decision-queue` label, fields in body), enumerable
  by label today; label creation owed on landing. Permanent
  storage and SLA measurement remain unruled.
- **U-4 — Digest + metrics destination:** daily issue,
  discussion, committed file, or Pages — unnamed; retention
  rule needed. Digest workflow in os-workflows (#258),
  destination not ruled.
- **U-5 — Staging environment:** does not exist. Host,
  secrets, and environment protection are owner-reserved;
  definition of done, weekly demo, and outcome metrics
  block on it.
- **U-6 — Role-file reconciliation: resolved on branch.**
  Cleaner/documentation/planner are builder specialisations,
  merger and slice lead have own files, owner has own file
  (os-owner), automation is a roster row not a role file.
  Ratified by Khaled's approval, effective on landing.
- **U-7 — Unnamed people:** coordinator alternate, human
  successor, merger seat holder. The repo can hold names
  once Khaled appoints; until then the roster has holes.
- **U-8 — Handover procedure home: resolved on branch.**
  Workflow: `.agents/workflows/coordinator-handover.md`
  (os-workflows).
- **U-9 — Evidence refresh:** the plan §1.1 census is
  one-off; no script, no refresh cadence, raw data unhomed.
  Without it the quarterly rule review has no input beyond
  the metrics workflow.
- **U-10 — Capability-tag vocabulary:** assignment matching
  assumes tags that are never enumerated.
- **U-11 — Specs home:** "specs define behaviour" assumes a
  specs home; none exists on base. Decide a global specs
  home or amend the one-home rule.
- **U-12 — Cost metering:** token/compute spend is not in
  the GitHub API; no provider source, budget unit, or
  hard-stop mechanism is named. Name the source or descope
  to budget-field-only. Blocks cost metrics/control only.
- **U-13 — Labels/projects declarative home:** label set and
  project columns are platform settings; a sync script is a
  new mechanism needing anti-over-engineering answers, and
  D-0009 rejected the assignee/project state machine
  (revisit 2027-01-09). Without a declarative home the state
  vocabulary drifts from its checklist.
- **U-14 — `35-configuration.md` dependency:** cited as
  landed in the plan (os-plan), absent on census base `84020ab` and on dev `c0e964a3`
  (PR #246 branch only, with D-0010). Land #246 first or
  re-home the seed-vs-admin configuration row.

Blocking for Phase 1–2: U-1, U-3, U-4, U-14.

## Consequences

This record is accepted (approved by Khaled, decision 16,
own voice 2026-12-27 21:23 EET; 20:40 EET relay is
history). #255–#259 have landed; #260–#264 land in the
declared order, and on that OS landing completing the
repeals above take effect as ruled. Settings enablement
(branch protection, auto-merge) remains an owner settings
action for Khaled, applied and API-verified separately;
nothing here claims those settings are already enabled.
Until OS landing completes every current rule — dual
records where the tier table is not yet on `dev`, no
auto-merge, cadence, board — remains binding exactly as
written.
