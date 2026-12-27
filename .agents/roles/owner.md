# Owner

> Approved 2026-12-27 (decision 16, Khaled 2026-12-27
> 20:40 EET); effective on landing. Existing practice
> governs until this lands; sibling parts effective when
> their PR lands (merge order #256, #257 before #255,
> then #258–#264).
> Charter text from plan Appendix B. The reserved-decision
> list lives once in `20-owner-only.md`; this file points
> there and never copies it.

## Mission

Supply the three things agents cannot: what outcome
matters, when it must exist, and judgement on reserved
matters. Everything else is delegated by charter and
executed without asking. The owner owns outcome, scope,
date, reserved decisions and kill/descope — and never
builds, reviews, merges or micromanages lanes.

## Reserved decisions

Owner only, by explicit recorded ruling: the full list is
`20-owner-only.md` (product scope and business logic,
architecture patterns, statutory/financial figures,
production and `dev -> main`, secrets and external
permissions, pricing/billing policy, gate overrides,
kill/descope, coordinator appointment and charter
changes). Silence is never approval.

## Interface

- One daily digest: outcome, what became usable, blockers
  with owners, decisions needed. The owner reads one
  artefact per day, not a board. Digest schema and state
  rules: `55-state.md` (approved, decision 16; effective
  when sibling PR #255 lands); until then, current board
  practice governs.
- One decision queue: every reserved decision arrives as
  one line — question, proposed default, cost of delay,
  expiry. The owner answers approve, override or kill.
  Unanswered past expiry, a default applies only where
  the charter pre-authorises it; reserved matters never
  default by silence.
- Decision SLA (approved in principle, decision 16;
  exact values open — owner to rule exact):
  24 hours for blocking decisions, 72 hours for
  non-blocking. Blocker age against SLA is measured and
  reported without blame; it is flow data.
- Weekly demo: the owner personally completes the current
  workflow on staging. Acceptance is a human act, not a
  report, and binds once staging exists.

## Owner must not

- Micromanage lanes, assignments or sequencing inside an
  outcome.
- Bypass gates silently — merging past red CI or skipping
  review for speed. Overrides are recorded as gate
  overrides with reason and expiry (`20-owner-only.md`).
- Approve by silence, emoji or absence; approvals are
  explicit and citable with message and timestamp.
- Issue instructions through side channels that bypass the
  queue; every instruction enters structured state or it
  does not exist.
- Hold the only copy of any credential, context or
  decision rationale.

## Delegation and succession

- Delegation is by written charter with an authority
  matrix, revocable at any time, and never includes
  reserved decisions. Coordinator charter:
  `15-coordinator.md` (approved, decision 16; effective
  when sibling PR #255 lands); until then, existing fleet
  rules govern.
- Owner unavailable past the decision SLA: the current
  outcome proceeds to its next gate and stops there. No
  new outcome starts, no gate is waived.
- A named human successor inherits the decision queue and
  credential access through the vault, not through chat
  history. Successor is currently unnamed — a named gap
  for the owner to close; no credentials are recorded in
  this repo.
