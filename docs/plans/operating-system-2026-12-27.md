# Agentic Repository Operating System — plan of 2026-12-27

**Status:** dated proposal, 2026-12-27. Normative target-state design
awaiting owner approval (Phase 0 gate: owner ruling recorded). Until
that ruling, nothing in this document overrides the current rules;
on approval, the status line flips to approved with the ruling
citation, and each mechanism lands in its own home (rules, roles,
workflows, runbooks, metrics, templates, platform settings) — this
plan holds the evidence, scaling tiers, gap register, sequence, and
traceability, and links to those homes rather than copying them.
**Scope:** a software product repository built by many AI agents
under one human owner.
**Design goal:** delivery, coordination, no conflict, and the best
engineering experience — without over-engineering. Every mechanism
must pass the anti-over-engineering test (simplest thing that works;
measurable trigger for more; what it deletes; which of delivery /
conflict / coordination / engineering experience it serves, and how
we will know) or it does not exist.

## 1. Evidence base and design constraints

Design choices trace to measured repository evidence or to external
evidence graded in §14. Evidence is stated as constraint, not
narrative.

### 1.1 Repository measurements (avuny/platform, 21–27 Dec 2026)

Counts corrected against base `dev` `84020ab` (2026-12-27): the
source draft's "9 rule files, 472 lines; decisions D-0001…D-0010"
does not match the base — on `84020ab` there are **8 rule files
totalling 297 lines** and decisions **D-0001…D-0009** (D-0010 and
`.agents/rules/35-configuration.md` exist only on the PR #246
branch; see U-14). Census figures below are from the full PR/board
census run 2026-12-27; on-disk counts were verified on the base.

| Measurement | Value | Design constraint it imposes |
|---|---|---|
| Merged PRs | 126 in 7 days (~21/day), 12 authoring identities | Generation capacity is not the constraint; review, integration, and outcome selection are |
| User-facing features | 1 of 126 merges (0.8%); docs/process 37, foundation 30, tests/CI 27, product code 16, fixes/cures 15 | Work intake must be outcome-gated; merge count must never be a progress metric |
| Coordination comments | 2,887 board comments = 63% of all repo comments; ~23 board posts per merged PR | Narration does not scale; state must be structured and machine-readable |
| Review load | Mean 4.3 review records/PR, median change 2 files / 81 additions | Review depth must be risk-tiered; uniform dual review wastes the scarcest resource |
| Release state | `main` = initial commit; `dev` 337+ commits ahead at census, head `84020ab` at base; 0 deployments, 0 environments | Definition of done must terminate at staging, not at merge |
| Branch protection | `dev` and `main` both `protected: false` (verified live 27 Dec) | Gates that exist only as convention do not exist; use platform enforcement |
| Open issues | 43–46 open; foundation 16, prep ≥ ready (7/7), P0-foundation 11 | Intake needs WIP limits and kill criteria; parked work must be visibly parked |
| Identity | Coordinator posts under owner login; 16 merged PRs authored as owner | Every actor needs its own bot identity; delegated voice must be distinguishable from owner voice |
| Rules on disk | 8 rule files, 297 lines (`00`–`70` on base); decisions D-0001…D-0009 | Rule system exists and is read before typing; new rules join it, one rule one home |
| Structure | 23 packages, 2 products; ~38% of source truly consumed, ~51% inventory | Foundation work requires a named consumer; inventory is a liability with decay |
| Proof | ~887 test cases, persisted Postgres CI; no persisted browser E2E in CI, no staging | Evidence levels must be labelled and never conflated |

### 1.2 What the evidence forbids

1. Coordination by comment volume. Comment throughput grows linearly
   with agents and quadratically with interactions; outcome
   throughput does not.
2. Uniform review depth. Reviewer attention is the bottleneck
   resource at any agent count above ~5.
3. Activity quotas. Any countable artefact (PRs, comments, closures,
   reactions) becomes the optimisation target.
4. Convention-only gates. Unprotected branches plus written rules
   produce unenforced rules.
5. Consumer-less foundation. Inventory built ahead of use rots while
   its design assumptions move.

## 5.4 Federation at scale — parked

**Status: parked.** No federation mechanism is built now; this
section records the trigger and the shape so it is not reinvented
under pressure.

Trigger: more than 8 active seats under one coordinator (span of
control), or more than one product running concurrent outcomes under
an owner-approved exception to the one-global-outcome rule.
Measurable precursors: blocker age rising, assignment latency
rising, or digest inaccuracy.

Shape when triggered: each product/domain gets a sub-coordinator
owning its local queue, locks, and digest; the global coordinator
owns the outcome register, cross-domain dependencies, shared-package
contention, and the owner interface. Federation adds a layer only
when span of control is measurably exceeded — never by headcount of
registered (parked) agents, who cost no coordination.

## 13. Scaling tiers

WIP limits do not change with scale: 1 global outcome, 1 open PR
per builder, review queue ≤ 2× reviewer seats, ready queue ≤ 2
weeks. More agents means more parked capacity and faster pull, not
more parallel outcomes.

### 13.1 Five agents

One coordinator (part-time role acceptable), one slice lead,
builders/reviewers shared seats, platform gates, daily digest,
manual assignment from the ready queue. No sub-coordinators, no
custom bots beyond digest/metrics. Simplicity is the feature.

### 13.2 Twenty agents

Dedicated coordinator, risk-tiered review with reviewer seats scaled
first, merge queue, lock register, duplicate detection, assignment
automation, federation only if two products run concurrent
owner-approved outcomes.

### 13.3 One hundred agents

Federated sub-coordinators per product/domain (span ≤8 each, §5.4),
global outcome register, shared-package contention arbitration,
automated assignment and cost accounting mandatory, merge queue with
batching, review tiering with T0/T1 auto-land at scale, sampling
audit of T1 merges. The coordinator layer manages queues and
exceptions; no human or agent reads individual task traffic.
Sampling-audit procedure is deliberately unspecified until this tier
is approached.

### 13.4 Rule lifecycle

Quarterly (or per 3 outcomes) rule review: every rule and
automation must re-pass the anti-over-engineering test with metrics;
failing mechanisms are deleted in the same change that reports them.
Rules only grow by evidence. The binding home for guidance budgets
and this lifecycle is
[`.agents/rules/60-guidance.md`](../../.agents/rules/60-guidance.md);
this plan records the cadence, the rule file governs it.

## 14. External evidence and pattern grading

Headline finding across credible sources: **nobody coordinates mass
agents by narration.** Working systems use bounded tasks, machine
gates, risk-tiered review, structured state, and budgets.

| Pattern | Source | Evidence strength | Design consequence here |
|---|---|---|---|
| Risk-tiered auto-land: 535k diffs, review load −35%; generation scaled, review did not | Meta RADAR (arXiv:2605.30208) | Strong — production scale, measured | Risk tiers T0–T3, T0/T1 auto-merge, reviewer scaling first |
| Coding-agent identity + gates; separation-of-duties gaps remain | Copilot coding agent studies (ACM 10.1145/3793302.3793579) | Strong — platform behaviour | Own bot identity per agent; author ≠ reviewer ≠ merger enforced by permissions |
| Orchestrator–worker delegation contracts, effort scaling; ~15× token cost vs single agent | Anthropic multi-agent research | Moderate — vendor-reported, consistent | Bounded task contracts, per-outcome budgets, parallelism only on critical path |
| Agent PR empirics: 33,596 PRs; reviewer abandonment is top rejection cause; merge ≠ value | arXiv:2509.14745 | Strong — large sample | Forbidden anti-metrics, review-queue WIP limit, staging definition of done |
| Reliability horizon: task success decays with task length | METR evaluations | Moderate — benchmark-based | Bounded task sizing, one-session tasks |
| Destructive-action incident; capability removal as fix | Replit casebook (wallfacer.ai) | Anecdotal but instructive | Permissions over rules for destructive capability |
| AGENTS.md / rule-file census across repos | arXiv:2610.31715 | Moderate — descriptive | Rule files as agent interface; keep short, pointer-based |
| Cost per solved task as governing budget | Cross-source | Moderate | Cost per accepted capability (metering gap U-12) |

Speculation is labelled as such wherever used; no mechanism in this
plan depends on an ungraded claim.

**Excluded patterns** (no production evidence; excluded until
evidence exists, recorded here to prevent re-proposal): agent
voting, free-form agent negotiation, reputation markets.

## 15. Gap register

Status as of 2026-12-27 against base `84020ab`. "Open" rows close
only when the proposed home lands or the platform setting is
verified via API — not when the intention is recorded.

### 15.1 Practised but not recorded — record or abolish

| Practice | Proposed home | Owner | Status |
|---|---|---|---|
| Coordinator deltas / cure marks / reaction windows | Abolish; replaced by event-driven state + daily digest; record abolition in lanes rule | Coordinator | Open — abolition must be explicit, dated, owner-cited |
| Press/hold merge decisions | Quality gates + merge queue; record in lanes rule | Coordinator | Open |
| Decision numbering and relay format | Decision register format in decisions README | Coordinator | Open |
| Review routing and cover assignment | Risk tiers + CODEOWNERS; record in lanes rule | Coordinator | Open — blocked on U-1 |
| Identity-exception labels | Abolish as routine; identity rule | Owner | Open |
| Board successor/freeze procedure | Structured state replaces the board; record in lanes rule | Coordinator | Open |

### 15.2 Recorded but not enforced — enforce by platform

| Rule | Enforcement | Owner | Status |
|---|---|---|---|
| Branch protection on dev/main | Platform setting + required checks | Owner | Open — both branches `protected: false` at base |
| Bot identity per agent, never owner login | GitHub App per agent; remove PAT path | Owner | Open — coordinator bot is the critical one |
| Author never merges own PR | Platform review rules + CODEOWNERS | Coordinator | Open |
| Exact-head review validity | Platform dismiss-stale-reviews setting | Coordinator | Open |
| Guidance budgets | CI guidance-check | Coordinator | **Done** — already enforced (`scripts/guidance-check.mjs`, merge-blocking) |

### 15.3 Missing entirely — add by trigger

| Missing mechanism | Home | Trigger / owner | Status |
|---|---|---|---|
| Kill/descope criteria per outcome | Outcome intake template | Immediate; owner | Open |
| Seed vs admin configuration classification | `.agents/rules/35-configuration.md` + D-0010 | Coordinator maintains | **Not on base** — exists only on PR #246 branch; sequence must land it first or re-home (U-14) |
| Merge queue | Platform setting | PR volume >5/day; coordinator | Open — trigger already met (~21/day) |
| Cost limits per outcome | Budget in outcome intake + digest | Immediate; owner sets budget | Open — metering source unnamed (U-12) |
| Staging environment + DoD gate | Environments with protection | Phase 1 outcome; owner | Open — 0 deployments/environments (U-5) |
| Duplicate-work detection | Automation bot on issue/PR open | First duplicate; coordinator | Parked until trigger |
| Shared-file lock register | Bot + label | First collision; coordinator | Parked — storage undecided (U-2) |
| Coordinator term/rotation/alternate | Coordinator charter + roster | Immediate; owner | Open — alternate unnamed (U-7) |
| Owner decision SLA + queue | Owner charter | Immediate; owner | Open — SLA values and queue storage undecided (U-3) |

## 16. Implementation sequence

| Phase | Deliverable | Gate |
|---|---|---|
| 0 | Owner approves this plan; coordinator + owner charters adopted | Owner ruling recorded in the decision register |
| 1 | Branch protection + required checks + CODEOWNERS + dismiss-stale-reviews; bot identity per agent incl. coordinator | Platform settings verified via API |
| 2 | Structured state: labels/projects state machine, decision register format, lock register, digest generation from API | Digest produced from API state alone |
| 3 | Risk-tiered review + merge queue + T0/T1 auto-merge; WIP limits in queue tooling | Review queue age measurable and bounded |
| 4 | Outcome intake template with date/kill criteria; cost budget per outcome; metrics dashboard | First outcome runs end-to-end under the system |
| 5 | Staging environment + DoD evidence gate; weekly owner demo | Owner completes workflow on staging |
| 6 | Automation additions by trigger only; quarterly rule review (§13.4) | Each addition passes the anti-over-engineering test in writing |

No phase adds process ahead of its gate. Each phase deletes at
least one manual practice it replaces, and the phase PR names the
deletion.

## Unmapped items — decisions needed (U-1…U-14)

Items with no home or no ruling in the plan. Blocking for Phase 1–2:
U-1, U-3, U-4, U-6, U-14. U-12 blocks cost metrics/control only.

- **U-1 CODEOWNERS vs bot seats.** The plan assumes CODEOWNERS
  routes review to seats; GitHub CODEOWNERS cannot name GitHub
  Apps/bots, only users/teams with write access. Current file
  routes everything to the owner, making the owner required
  reviewer. Decide: teams per seat, human seat-holders, or
  label/bot routing with CODEOWNERS as path-ownership record only.
- **U-2 Lock register storage:** label-per-surface, committed file,
  or bot state — unnamed. A committed file merge-conflicts on
  itself.
- **U-3 Decision-queue storage:** issue, project, or register file
  — unnamed. Affects digest generation and SLA measurement.
- **U-4 Digest + metrics destination:** daily issue, discussion,
  committed file, or Pages — unnamed; retention rule needed.
- **U-5 Staging environment:** does not exist. Host, secrets, and
  environment protection are owner-reserved; definition of done,
  weekly demo, and outcome metrics block on it.
- **U-6 Role-file reconciliation:** plan roles (owner, coordinator,
  slice lead, builder, reviewer, merger, automation) vs existing
  files (builder, cleaner, coordinator, documentation, planner,
  reviewer). Cleaner/documentation/planner have no plan counterpart
  — abolish, keep as builder specialisations, or map
  planner→slice lead? Merger: own file or exception duty?
  Automation: role file or runbook only?
- **U-7 Unnamed people:** coordinator alternate, human successor,
  merger seat holder. The repo can hold names once the owner
  appoints; until then the roster has holes.
- **U-8 Handover procedure home:** workflow vs runbook — minor,
  pick one.
- **U-9 Evidence refresh:** §1.1 census is one-off; no script, no
  refresh cadence, raw data unhomed. Without it the §13.4 rule
  review has no input beyond the metrics workflow.
- **U-10 Capability-tag vocabulary:** assignment matching assumes
  tags that are never enumerated.
- **U-11 Specs home:** "specs define behaviour" assumes a specs
  home; none exists on base (the tenant SPEC lives in a package).
  Decide a global specs home or amend the one-home rule.
- **U-12 Cost metering:** token/compute spend is not in the GitHub
  API; no provider source, budget unit, or hard-stop mechanism is
  named. Name the source or descope to budget-field-only.
- **U-13 Labels/projects declarative home:** label set and project
  columns are platform settings; a sync script is a new mechanism
  needing anti-over-engineering answers. Without it, the state
  machine drifts from its checklist.
- **U-14 `35-configuration.md` dependency:** cited as landed in the
  draft, absent on base `84020ab` (PR #246 branch only, with
  D-0010). Land #246 first or re-home the §15.3 row.

## Appendix C — Evidence traceability

Each design choice traces to §1.1 measurements, §14 graded external
evidence, or a stated principle (outcome over activity; WIP limits
over headcount; pull not push; automation over narration;
machine-readable state; least privilege; small blast radius;
separation of duties; labelled evidence levels; every rule earns its
place). Choices with no trace do not enter the rule set.

Repository numbers verified on base `dev` `84020ab` (2026-12-27):
8 rule files / 297 lines, decisions D-0001…D-0009, 23 packages,
2 products, guidance-check merge-blocking in CI, CODEOWNERS routing
to the owner only. Verified live the same day: branch protection
`false` on `dev`/`main`, 43 open issues with foundation/prep labels
dominant. Census figures (126 merges and category split, 2,887
board comments, 4.3 review records/PR, ~887 test cases, ~38%
consumed / ~51% inventory) come from the full PR/board census run
2026-12-27; reproducing that census is U-9.

Traceability of the full plan to repo homes was checked section by
section: 96 checklist rows mapped across rules, roles, workflows,
skills, decisions, plans, runbooks, metrics, templates, and platform
settings; 14 unmapped decisions (U-1…U-14 above); 9 settings-only
items that must not be faked in repo files; 7 guidance-budget risks
(root `AGENTS.md` line budget and the lanes-rule split are the hard
ones). Normative text lands in those homes; this plan is the dated
record of evidence, sequence, gaps, and open decisions.
