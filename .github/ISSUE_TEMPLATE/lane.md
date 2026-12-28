---
name: Lane issue
about: One vertical slice for one agent
labels: slice
---

## Outcome
<!-- Link the outcome issue this lane serves. A lane with no
     outcome is a named blocker or a verified critical risk —
     say which, or it does not enter the queue. -->

## Outcome criterion closed
<!-- The single outcome criterion this lane closes, quoted from
     the outcome issue. One lane, one criterion. -->

## Acceptance criteria
- [ ]

## Surfaces / packages touched

## Locks / shared surfaces
<!-- Shared surfaces this lane locks while active: rules,
     registries, generated files, root config, lockfile.
     One active lock per surface; queueing is visible here.
     Write "none" explicitly if there are none. -->
- Lock:
- Queued behind:

## Context bundle
<!-- Everything a fresh agent needs to reach productive work
     from this issue alone: spec/plan links, decision records,
     evidence so far, branch name. If the bundle is not enough,
     fix the bundle, not the agent. -->
- Spec / plan:
- Decisions relied on (linked):
- Evidence so far:
- Branch:

## Blocked by

## Duplicate check
<!-- Done at intake, before assignment: open PRs/issues and
     recent merges checked for overlapping paths/titles.
     A duplicate found later is an assignment failure. -->
- [ ] Open PRs/issues checked for overlap (date, by whom):
- [ ] Recent merges checked for overlap:

## Expiry
<!-- Assignment expiry: if no state transition by this date,
     the coordinator returns the task to the ready queue and
     the context bundle transfers (no automation enforces this
     yet). Prep/speculative work without a consumer and an
     expiry date does not enter the queue. -->
Expiry date:
