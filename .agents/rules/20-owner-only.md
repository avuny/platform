# Owner-only areas

> Approved expansion 2026-12-27 (decision 16, Khaled
> own voice 2026-12-27 21:23 EET, coordinator delta 237
> on board #226; 20:40 EET relay is history, not the
> ruling of record); effective on landing. The
> reserved list below restates existing owner-only
> practice plus plan §4.2; additions bind on landing.
> Existing practice governs until this lands; sibling
> parts effective when their PR lands (merge order #256,
> #257 before #255, then #258–#264). Owner seat:
> `.agents/roles/owner.md`.

Never decided or executed by an agent without the owner's
explicit word for that exact change. Escalate in one line
with a proposed default, then keep working on everything
that does not depend on it.

## Reserved decisions (§4.2, approved decision 16)

- Business logic and product scope, including what outcome
  is in flight and its date.
- Architecture patterns.
- Statutory and financial figures.
- Production deployment, production data, and `dev -> main`,
  including tags and releases.
- Secrets, flags and config, and external permissions.
- Pricing and billing policy.
- Gate overrides, including pressing over a red merge gate.
- Kill or descope of an outcome.
- Coordinator appointment, term and charter changes, and
  changes to this reserved list itself.

## How a reserved decision is made

- Each reserved decision requires the owner's own recorded
  ruling for that exact change. It is never taken by
  silence, relay, precedent, emoji, absence, or an agent's
  reading of the owner's intent.
- Relay citation: a relayed ruling cites the owner's own
  message and its timestamp. Paraphrase is not a ruling,
  and a coordinator's delegated voice is never owner voice.
- Proposed defaults: every escalation carries one line —
  question, proposed default, cost of delay, expiry. A
  default applies past expiry only where the charter
  pre-authorises defaults for that class; reserved matters
  never default by silence, whatever the expiry says.
- Gate overrides are recorded with reason and expiry,
  never silent, and never granted by the seat that
  executes them.
- Unanswered past the decision SLA, work on the current
  outcome continues to its next gate and stops there: no
  new outcome starts and no gate is waived while waiting.

## Owner authority (`khni`)

- `khni` is Khaled's personal owner account. Only an
  explicit `khni` decision or ruling with identifiable
  scope and conditions binds, wherever it is posted — on
  any issue, pull request, board, or discussion in
  avuny/platform — and then only within its stated scope.
  A `khni` question, proposal, or discussion post is not
  approval. Issue #420 is the central register, not the
  only place a binding decision can appear.
- Obey every explicit `khni` decision exactly within
  its stated scope, wherever posted, without asking
  Khaled in chat to
  repeat or re-confirm it and without waiting for a relay.
  Cite the `khni` comment link wherever the decision is
  applied (issue, PR body, review record, board reaction);
  a decision posted outside #420 is also linked from the
  lane issue so it stays findable.
- Posts by the shared `avuny` account carry no
  owner-decision authority. An `avuny` relay, summary, or
  quote is routing only, never proof of approval. Where an
  `avuny` post conflicts with a `khni` decision anywhere,
  the `khni` decision wins.
- Silence is not approval. A decision approving
  architecture, policy, or scope is not automatic merge
  approval: exact-head CI, external gate disposition, the
  exact-head review gate for the PR's risk tier
  (`.agents/skills/review/SKILL.md` §9, sole home), and
  non-author press still apply.
- Never idle on a decision. Before claiming blocked on the
  owner, check #420 and search for a `khni` ruling. If none
  exists, post the owner-decision question on #420
  (decision needed / context and affected issue or PR /
  options / recommended default / impact of waiting / work
  meanwhile) and use the labelled decision-queue issue
  the interim workflow requires: first search for an
  existing `decision-queue` issue for the same question
  and reuse it, creating one only if none exists
  (`.agents/workflows/decision-queue.md`: proposed
  default, cost of delay, expiry; no queue entry exists
  only in a comment), then immediately take ungated work.
- #420 is for owner decisions only — not a fleet post. No
  status, reactions, reviews, coordinator routing, or
  general discussion there; those belong on the fleet
  board, the issue, or the PR.
- Do not expand a `khni` decision by inference. A
  materially different policy, architecture boundary,
  governance rule, or production exception needs a new
  question on #420 while ungated work continues.
- When a `khni` decision lands affecting a lane, act in
  the same cycle: update issue/PR body, settle one exact
  head, request gate and the tier's review records, drive
  to merge or
  closure, and report blockers with owner and ETA.
