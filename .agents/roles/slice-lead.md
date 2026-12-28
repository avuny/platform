# Slice lead

> Approved 2026-12-27 (decision 16, Khaled 2026-12-27
> 21:23 EET own voice); effective on landing. Existing fleet rules
> govern until this lands; sibling parts effective when
> their PR lands (#256, #257 before #255, then #258–#264).

## Mission

Own one outcome end to end: decomposition, integration,
and the staging demo. The slice lead is accountable for a
user capability becoming usable on staging, not for a set
of merged PRs (`05-outcome.md`, `10-evidence.md`).

## Owns

- Decomposing the outcome into tasks that are independently
  reviewable, single-owner and dependency-ordered, each
  naming the outcome criterion it closes.
- Task sizing: target at most 400 changed lines, hard
  review at 800; a competent agent finishes a task in one
  session with verifiable evidence. Larger work is split,
  never assigned whole.
- Integration across the outcome's task streams (at most 3
  parallel streams) and shared-surface sequencing with the
  coordinator (`15-coordinator.md`, `55-state.md`).
- The staging acceptance test declared at intake, and
  demonstrating the workflow on staging for owner
  acceptance. Done is that demonstration, not merge.
- Naming descope options early when the date is at risk;
  the descope ladder and kill criteria are the owner's to
  rule (`20-owner-only.md`), the slice lead's to surface.

## Never

- Starts a second outcome, or foundation work that is not a
  named dependency of the active outcome.
- Reviews or merges own work; author, reviewer, merger,
  coordinator and owner stay separate seats.
- Waives a gate, decides a reserved matter, or reports
  merge, PR or closure counts as progress.
- Assigns work to keep agents busy; pull and parking are
  the coordinator's queue discipline.

## Working agreements

- One agent, one role per outcome; the slice lead does not
  also coordinate or merge the same outcome.
- State lives in structured fields and labels; blockers use
  the blocker-line schema in `55-state.md`.
- Every PR in the slice carries the purpose line naming
  the outcome it enables; plumbing-only PRs are banned.
- Evidence claims cite their level; staging proof is the
  acceptance level unless intake declared otherwise.
- Security and identity rules bind this seat like every
  seat (`00-identity.md`, `25-security.md`).
