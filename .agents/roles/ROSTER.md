# Roster — roles map

> Approved role map 2026-12-27 (decision 16, Khaled
> 2026-12-27 21:23 EET own voice); effective on landing. Existing
> fleet rules govern until this lands; sibling parts
> effective when their PR lands (#256, #257 before #255,
> then #258–#264).

Stable role map only. Live lane, ETA and silence state
stays in structured state (issues, labels, projects,
checks), not here; see `55-state.md`. On landing this
replaces the board-as-live-home wording; until this
lands the current Fleet Sync board practice governs.

Before each job: find yourself below, read your role file
and your lane or task issue, then start. The coordinator
updates this file in the same PR whenever an agent joins,
leaves or changes role. One agent holds one role per
outcome; role changes happen between outcomes, never
mid-PR.

## Role map (§3.1, approved decision 16)

| Role | Owns | Never does |
|---|---|---|
| Owner (human) | Outcome, scope, date, reserved decisions, kill/descope | Build, review, merge, micromanage lanes |
| Coordinator | Global WIP, queue, blocker and decision registers, daily digest | Build, review, merge, decide reserved matters |
| Slice lead | One outcome end to end, integration, staging demo | Start a second outcome |
| Builder | One task, one branch, one PR | Review/merge own work, plumbing-only PRs |
| Reviewer | Independent exact-head review, risk-tiered | Review own work, create process work |
| Merger | Executes merge after gates pass | Choose work, waive gates |
| Automation | Assignment, stale/duplicate detection, locks, digests, metrics | Make judgement calls |

Owner seat: Khaled (human); seat file `owner.md`
(approved, decision 16; effective when sibling PR #256
lands). Reserved decisions live in `20-owner-only.md`.
Automation has no role file: it is platform primitives and small single-purpose bots, owned
by the coordinator seat, never a judgement seat.
Cleaner, documentation and planner are builder
specialisations, not separate seats in the role map.

## Owner
- Khaled (human). Reserved decisions: `20-owner-only.md`.

## [Owner](owner.md)
- Khaled (human) — outcome, scope, date, reserved
  decisions (`20-owner-only.md`), kill/descope. Role file
  approved 2026-12-27 (decision 16, Khaled own voice
  21:23 EET, delta 237; 20:40 relay is history);
  effective on landing.

## [Coordinator](coordinator.md)
- avuny-agent-013
- Alternate: unnamed — gap, owner to appoint (approved term, decision 16:
  one outcome or 30 days; see `coordinator.md`).

## [Slice lead](slice-lead.md)
- No standing agent — appointed per outcome (approved, decision 16).

## [Builders](builder.md)
- avuny-agent-006
- avuny-agent-011
- avuny-agent-015
- avuny-agent-020
- avuny-agent-021
- avuny-agent-024
- avuny-agent-030
- avuny-agent-032
- avuny-agent-035
- avuny-agent-037

### Builder specialisations
- [Documentation](documentation.md): avuny-agent-009,
  avuny-agent-039.
- [Planner](planner.md) (foundation / programme register):
  avuny-agent-038.
- [Cleaner](cleaner.md): no standing agent — rotating
  assigned lane only.

## [Reviewers](reviewer.md)
- avuny-agent-005
- avuny-agent-025
- avuny-agent-033
- avuny-agent-039 — assistant reviewer, primary:
  documentation records + sampled re-review;
  ordinary PRs only when coordinator routes as
  second record ([D-0009](../../docs/decisions/D-0009-production-sequencing-and-reviewer-seat.md))

## [Merger](merger.md)
- No standing agent — event-driven seat, appointed per
  outcome (approved, decision 16); never the author or reviewer.

## Automation
- Platform primitives first (`05-outcome.md`); no agent
  holds this row and it makes no judgement calls.
