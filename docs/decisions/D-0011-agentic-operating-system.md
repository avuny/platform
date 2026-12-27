# D-0011 — Agentic operating system

Date: 2026-12-27. Status: accepted — operating system
approved by Khaled (decision 16, 2026-12-27 20:40 EET):
"I approve the OS"; effective on landing (merge order
#256, #257 before #255, then #258–#264). Source:
coordinator-rule plan (agentic repository operating system,
normative target-state design, approved by the owner),
census of avuny/platform 21–27 Dec 2026.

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

Evidence corrected against `dev` at 84020ab, superseding the
plan's §1.1/Appendix C counts: the rule system on `dev` is
8 files, 297 lines under `.agents/rules/` (not 9 files, 472
lines), and landed decisions are D-0001…D-0009 (not
D-0001…D-0010). D-0010 is reserved by PR #246 (seed-vs-admin
configuration rule) and is not on `dev`; this record is
therefore D-0011. Census figures above are the plan's, not
re-verified here.

## Decision summary

Adopted: the operating system as target state, approved by
Khaled (decision 16, 2026-12-27 20:40 EET), effective on
landing (merge order #256, #257 before #255, then
#258–#264): one global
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

Sibling-branch homes above land on the named branches
from base `84020ab`; until each merges, the path names are
the agreed homes, not yet files on `dev`. This table is the
complete home list — every rule, role, workflow, template,
runbook, metrics, plan, and gate home for this operating
system appears above.

Merge order: `bot-037/os-owner` (#256) and
`bot-037/os-lanes` (#257) merge before
`bot-037/os-rules-roles` (#255) — #257 first because dev
`50-lanes.md` still names frozen Fleet Sync #6 as the live
board while #255's review skill names #226, so landing #255
first would leave binding guidance contradicting itself; and
the roster in #255
references `.agents/roles/owner.md`, which only #256
supplies, so landing #255 first would leave that pointer
dangling on `dev`. Guidance-check does not catch backtick
path references, so this order is declared here, not
machine-enforced. Then #258–#264 land. The operating system
is effective on landing in that order.

## Conflicts and repeals

Khaled's approval (decision 16, 2026-12-27 20:40 EET) rules
on each conflict as follows; the repeals take effect on
landing (merge order #256, #257 before #255, then
#258–#264).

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
- Dismiss stale reviews on new head; 2 approvals from the
  reviewer pool, no single reviewer mandatory.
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
  landed in the plan (os-plan), absent on base `84020ab`
  (PR #246 branch only, with D-0010). Land #246 first or
  re-home the seed-vs-admin configuration row.

Blocking for Phase 1–2: U-1, U-3, U-4, U-14.

## Consequences

This record is accepted (approved by Khaled, decision 16,
2026-12-27 20:40 EET). The sibling PRs land in the merge
order above (#256, #257 before #255, then #258–#264); on
landing the repeals above take effect as ruled.
Settings enablement (branch protection, auto-merge) remains
an owner settings action for Khaled, applied and
API-verified separately; nothing here claims those settings
are already enabled. Until landing every current rule —
dual records, no auto-merge, cadence, board — remains
binding exactly as written.
