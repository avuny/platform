# Metrics

**Status:** approved by Khaled, decision 16, 2026-12-27 20:40 EET
("I approve the OS"); effective on landing (merge order #256, #257
before #255, then #258–#264). The dashboard workflow is Phase 4;
these definitions land first so the workflow has a contract to implement.
**Scope:** plan §11 — outcome, flow, quality, and cost metrics, plus
coordinator audit metrics (digest accuracy, plan §3.4).

Every metric is measured from API state, never self-report. If a
number cannot be derived from the API (or a named external source),
it is not reported — the gap is flagged instead of estimated.

**Assignee assumption — D-0009 conflict, flagged.** Several flow
metrics below name the GitHub `assignee` field as their API
source (WIP age, blocker age by owner, assignment latency).
D-0009 **rejected** assignees + project-board state machine —
bots cannot be assignees — revisit 2027-01-09. Until that
revisit rules otherwise, any metric whose only source is the
assignee field is reported `n/a (D-0009)`, never estimated and
never silently re-sourced: the seat must be named in structured
state the API can read (label + seat named in the issue record)
before the metric computes. This file does not repeal D-0009.

## Outcome metrics

| Metric | Definition | API source | Blocked on |
|---|---|---|---|
| Capabilities accepted on staging | Count of outcome acceptance tests passed by a human completing the named workflow on staging, per outcome and cumulative | Outcome issue (acceptance record: who, when, staging build) + deployments API | Staging does not exist yet (0 deployments, 27 Dec 2026; unmapped U-5). Until then this metric is `n/a`, never substituted with merge count |
| Time outcome start → staging acceptance | Elapsed time from outcome issue creation (intake complete: capability, date, kill criteria) to the acceptance record | Issues API timestamps + acceptance record | Same staging gap (U-5) |
| Production promotions | Count of `dev → main` promotions with owner ruling cited | Branches/commits API + decision register | None; currently 0 (`main` is the initial commit) |

## Flow metrics

| Metric | Definition | API source |
|---|---|---|
| Lead time | Task ready → merged, per task; report median and oldest, not only mean | Issue label/assignment timestamps → PR `merged_at` (issues + pulls APIs, timeline events) |
| WIP age | Age of every open task/PR against WIP limits (1 outcome, 1 open PR per builder, review queue ≤ 2× reviewer seats) | Pulls/issues APIs: `created_at`, labels; per-builder split needs a seat source — assignee field rejected by D-0009, `n/a` until ruled |
| Review queue age | Time from review requested (or PR ready) to first independent exact-head review record; oldest item called out | Pulls API: requested reviewers, reviews with commit SHA |
| Blocker age by owner | Time since blocker label applied, grouped by the seat named as blocker owner; measured against decision SLA (24h blocking / 72h non-blocking, to be owner-ruled exactly) | Issue timeline: label events + owner seat named in the issue record (assignee rejected by D-0009 — see flag above) |
| Assignment latency | Task ready → assignment recorded (seat + branch + expiry) | Issue timeline: label events + assignment record; assignee events unavailable under D-0009, `n/a` until a seat source is ruled |
| Merge-queue wait | Time from PR entering the merge queue to merge | Merge queue / check-run timestamps; `n/a` until merge queue is enabled (settings item, Phase 1/3) |

## Quality metrics

| Metric | Definition | API source |
|---|---|---|
| Escaped defects by tier | Defects found after merge, attributed to the tier (T0–T3) of the PR that introduced them | Issues API with `escaped-defect` label linked to the introducing PR's tier label |
| Revert rate | Revert PRs ÷ merged PRs over the window (diagnostic ratio, not a target) | Pulls API: merged PRs whose title/body marks a revert of a named PR |
| Gate-override count | Recorded owner gate overrides, each with reason and expiry; expired-but-still-active overrides called out | Decision register entries (repo) — counted, never self-reported in prose |
| Review records per PR by tier | Independent exact-head review records per merged PR, split by tier; T0 expected ~0, T1 = 1, T2 = 2 | Pulls API: reviews bound to head SHA + tier label |

## Cost metrics — metering gap flagged (U-12)

| Metric | Definition | Source |
|---|---|---|
| Token/compute cost per accepted capability | Total agent spend for an outcome ÷ capabilities accepted on staging for that outcome | **No source exists yet** |
| Cost per outcome vs budget | Spend against the budget set at outcome intake; exhaustion triggers the descope ladder | **No source exists yet** |

**Gap (unmapped item U-12):** token/compute spend lives in agent
platforms, not in the GitHub API. No provider source, budget unit,
or hard-stop mechanism is named in the plan, and three plan sections
depend on it (automation row 11, §11 cost metrics, §12.5 cost
control). Until the owner rules a metering source — or descopes
cost to a budget field on the outcome issue only — these two metrics
are reported as `unmetered`, the budget is recorded but unenforced,
and no spend figure is estimated from activity counts. Multi-agent
execution costing an order of magnitude more than single-agent is
the reason this gap matters; it is not a substitute for measurement.

## Coordinator audit metrics

The coordinator is measured by the flow metrics above plus:

- **Decision-queue age:** oldest unanswered reserved decision
  against its expiry and the owner decision SLA. Source: decision
  queue records (storage undecided, U-3) — `n/a` until homed.
- **Digest accuracy:** every factual claim in the daily digest
  (outcome state, usable-since-yesterday, WIP, oldest PR age,
  blocker ages, review queue size, decisions needed) is checked
  against API state at digest time. Accuracy = claims verified ÷
  claims made; any claim that cannot be checked from the API is
  itself a defect in the digest. Judgement lines (on track / at
  risk) are excluded from the ratio but must cite the numbers they
  rest on. A digest that reports progress the API cannot confirm —
  above all, merge activity presented as usable capability — fails
  accuracy regardless of the ratio.

## Forbidden anti-metrics

Never targets, never reported as progress (plan §11):

- PR count
- Commit count
- Comment count
- Reaction count
- Closures per day
- Agents active
- Lines of code
- Slices per week
- Feature/plumbing ratios

These may appear only as diagnostic denominators (e.g. revert rate)
or in dated evidence snapshots. Any countable artefact becomes the
optimisation target; the 21–27 Dec evidence (126 merges, 1
user-facing feature) is what that failure looks like. If a report
needs one of these numbers to sound like progress, the outcome
metric it is avoiding is the story.

## Labels needed

Metrics above are only as real as the structured state they read.
These labels must exist (settings item 6; creation is a platform
setting, this list is the specification) before the dashboard
workflow can compute honestly:

| Label family | Values | Metrics it enables |
|---|---|---|
| Tier | `tier:T0`, `tier:T1`, `tier:T2`, `tier:T3` | Escaped defects by tier, review records per PR by tier |
| Severity | `P0`, `P1`, `P2`, `P3` | Blocker age by severity against SLA |
| State | `ready`, `assigned`, `blocked`, `in-review`, `parked` | Lead time, WIP age, assignment latency, review queue age |
| Blocker | `blocked` + owner seat named in the issue record (not assignee — D-0009) | Blocker age by owner |
| Outcome | `outcome` on the outcome issue; tasks link to it | Outcome metrics, cost per outcome (once metered) |
| Defect | `escaped-defect` linked to introducing PR | Escaped defects by tier |
| Decision | `decision-needed` with expiry in the record | Decision-queue age, digest accuracy |

Label events carry timestamps in the issue timeline, which is what
makes ages computable without self-report. Renaming or deleting a
label in this table breaks the metric that reads it; treat label
changes as schema changes.
