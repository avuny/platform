# Metrics

**Status:** approved by Khaled, own voice 2026-12-27 21:23 EET
(decision 16; 20:40 EET relay is history); effective on OS
landing (#255–#259 merged, #260–#264 in order). The dashboard
workflow is Phase 4; these definitions land first so the
workflow has a contract to implement.
**Scope:** plan §11 — outcome, flow, quality, and cost metrics,
plus coordinator audit metrics (digest accuracy, plan §3.4).
Plan home: `docs/plans/operating-system-2026-12-27.md` (#264);
decision home: D-0011 (#261) — references below resolve on OS
landing.

Every metric is measured from API state, never self-report. If a
number cannot be derived from the API (or a named external
source), it is not reported — the gap is flagged instead of
estimated. **Reporting window:** every metric is reported per
digest day and as a rolling 7-day window unless its row says
cumulative; a number without a window is not reported.

**Seat source (D-0009 reconciled).** Bots cannot be GitHub
assignees (D-0009, revisit 2027-01-09), so the computing seat
source is the live **`agent:avuny-agent-NNN` label** on the
issue/PR plus the assignment record in the issue (task, agent
identity, branch, lock set, expected evidence, expiry —
`.agents/rules/50-lanes.md`). Per-builder and assignment
metrics compute from those two sources; they are not `n/a`.
If the label and the assignment record disagree, the metric
reports the disagreement as a state defect, not a number.
This file does not repeal D-0009; no metric reads `assignee`.

## Outcome metrics

| Metric | Definition | API source | Blocked on |
|---|---|---|---|
| Capabilities accepted on staging | Count of **distinct capabilities** (one per outcome-issue capability line, deduplicated by capability id — re-acceptance, test-splitting and repeat passes never recount) accepted by the named acceptor (Khaled or his named delegate, per outcome workflow) completing the named workflow on staging, with the staging **build SHA matched to a deployment record** for that SHA. Acceptance is the structured record (capability id, acceptor, time, build SHA), verified against the deployments API — prose alone never counts | Outcome issue acceptance records + deployments API | Staging does not exist yet (0 deployments; U-5). Until then `n/a`, never substituted with merge count |
| Time outcome start → staging acceptance | Outcome issue creation (intake complete) → first acceptance record per capability | Issues API + acceptance records | U-5 |
| Production promotions | Diagnostic only, never a target: `dev → main` promotions, always paired with capabilities accepted in the same window | Branches/commits API + decision register | None; currently 0 |

## Flow metrics

Anti-gaming rules for every age below: ages run from the
**first** labelling/assignment event in the timeline and are
**cumulative** — removing and re-adding a label, toggling
`blocked`, or splitting a task never resets a clock; split
tasks inherit the parent's start. Task↔PR linkage is the
`Closes #N` / issue reference in the PR body plus the
assignment record's branch; an unlinked PR is a state defect,
counted separately, never silently dropped (no survivorship
exclusion: cancelled/parked tasks stay in the denominator,
named as such).

| Metric | Definition | API source |
|---|---|---|
| Lead time | First `ready` labelling → merged, per task; median + oldest, cancelled named | Issue timeline label events → PR `merged_at` |
| WIP age | Age of every open task/PR, reported against age thresholds (warn >24h, breach >72h — thresholds, not only count limits: 1 outcome, 1 open PR per builder via `agent:*` label, review queue ≤ 2× reviewer seats; ready-queue and stream counts reported alongside) | Pulls/issues APIs, `agent:*` labels |
| Review queue age | PR ready (or cure head pushed) → first independent exact-head record **on the current head**; a record on a superseded/void head does not stop the clock, a new head restarts it. Threshold: 4h verdict SLA. Records live where the fleet puts them — coordinator routing on the board + formal review records bound to head SHA; bots cannot be requested reviewers (D-0009 constraint), so requested-reviewers is never the source | Pulls API reviews with commit SHA + board routing |
| Blocker age by owner | Cumulative time `blocked`, grouped by blocker-owner seat (`agent:*` label + owner named in issue record), measured against the **severity response SLA** in `.agents/rules/55-state.md` (P0 immediate, P1 same working day, P2 next digest, P3 none) — not the owner-decision SLA, which binds only reserved decisions | Issue timeline + labels |
| Assignment latency | First `ready` → assignment record (seat + branch + expiry) posted | Issue timeline + assignment record |
| Merge-queue wait | Queue entry → merge | `n/a` until merge queue enabled (deferred 2027-01-20) |

## Quality metrics

| Metric | Definition | API source |
|---|---|---|
| Escaped defects by tier | Defects found after merge, attributed to the introducing PR's tier. Labelling honesty named: an unlabelled defect scores nothing, so the coordinator audit samples merged PRs for unlabelled escapes and reports the sample miss rate beside this metric | `escaped-defect` label linked to introducing PR; tier per vocabulary table |
| Revert rate | Diagnostic ratio, not a target: revert PRs ÷ merged PRs in window; revert identified by `Revert` title convention **and** linked original PR — title alone is self-report and insufficient | Pulls API |
| Gate-override count | Recorded owner gate overrides with reason + expiry; expired-but-active called out | Decision register |
| Review records per PR by tier | Diagnostic only — never a target (targeting it recreates the records-per-PR pathology). Expected: T0 = 0, T1 = 1, T2 = 2, **T3 = 2 + owner approval** (review skill §9) | Reviews bound to head SHA + tier |

## Cost metrics — metering gap flagged (U-12)

| Metric | Definition | Source |
|---|---|---|
| Token/compute cost per accepted capability | Outcome spend ÷ capabilities accepted; **precedence:** if spend is unmetered report `unmetered`, else if capabilities = 0 report `n/a (no capability yet)` — never divide by zero, never estimate | **No source exists yet** |
| Cost per outcome vs budget | Spend vs intake budget; exhaustion triggers descope ladder | **No source exists yet** |

**Gap (U-12):** spend lives in agent platforms, not the GitHub
API; no provider source, budget unit, or hard-stop is named.
Until Khaled rules a source or descopes to budget-field-only,
both metrics report `unmetered` and no figure is estimated
from activity counts.

## Coordinator audit metrics

- **Decision-queue age:** oldest unanswered reserved decision
  vs its expiry and the owner-decision SLA (proposed 24h
  blocking / 72h non-blocking, pending Khaled's exact ruling —
  `.agents/workflows/decision-queue.md`). Source: the interim
  labelled-issue home ruled in #258 (`decision-queue` label,
  fields in body) — measurable today; permanent storage U-3
  remains open and does not make this `n/a`.
- **Digest accuracy:** claims verified ÷ claims made, checked
  by a seat other than the digest author (coordinator audit
  sample) against API state at digest time; denominator is
  factual claims only, judgement lines excluded but must cite
  their numbers. An API-uncheckable claim is itself a defect.
  Merge activity presented as usable capability fails accuracy
  regardless of ratio.

## Forbidden anti-metrics

Sole home: `.agents/rules/05-outcome.md` §Forbidden
anti-metrics. This file points there and does not copy the
list; diagnostic-denominator use (e.g. revert rate) is as
ruled there.

## Label vocabulary (one reconciled table)

State labels are mutually exclusive — exactly one state value
at a time; transitions: `ready → assigned → in-review →
(merged/closed)`, any state → `blocked` (returns to prior
state, clock cumulative) or `parked` (named trigger/expiry).
`blocked` exists in exactly one family (state); blocker owner
is the `agent:*` label + issue record, not a second label.

| Family | Values | Notes / metrics enabled |
|---|---|---|
| Seat | `agent:avuny-agent-NNN` (live) | Per-builder WIP, blocker owner, assignment |
| State | `ready`, `assigned`, `in-review`, `blocked`, `parked` | Exclusive; lead time, WIP age, queue age |
| Tier | `tier:T0`…`tier:T3` | **Precedence:** the PR-template `Tier:` line (#259) is the author's claim; the `tier:*` label is set/confirmed by reviewer/coordinator and wins on disagreement (doubt classifies up, review skill §9) |
| Severity | `severity:P0`…`severity:P3` | Namespaced to avoid colliding with live `P0-foundation`-style labels; SLA = 55-state response SLAs. Decision SLA is a different clock (decision-queue age only) |
| Outcome | `outcome`, `decision-queue`, `decision-needed` | Outcome + decision-queue age |
| Defect | `escaped-defect` | Escaped defects by tier |

Labels not yet live are settings items (creation is a platform
setting; this table is the specification). Label events carry
timeline timestamps, which is what makes ages computable.
Renaming/deleting a label here is a schema change.
