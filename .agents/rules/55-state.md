# State and communication

> Approved 2026-12-27 (decision 16, Khaled 2026-12-27
> 21:23 EET own voice); effective on landing. The abolitions below
> supersede cadence practice on landing; until this lands
> existing fleet rules in `50-lanes.md` govern. Sibling
> parts effective when their PR lands (#256, #257 before
> #255, then #258–#264). Interim: board duties in the
> review skill/AGENTS govern until structured state
> (labels/projects/settings) actually exists; abolitions
> bite only then, never into a vacuum.

## Structured state over comments (§7.1)

- State lives in issue fields and labels, project columns,
  PR checks and reviews, the decision register, the lock
  register and the metrics API — queryable and auditable.
- Comments carry reasoning and evidence links only. Any
  status that exists only in a comment does not exist.
- Blocker age is measured from the structured timestamp of
  the blocker label or field, not from a comment.

## Event-driven, exception-only (§7.2)

- Notifications fire on state transitions that need action:
  task ready, review requested, gate failed, blocker aged
  past SLA, decision needed, outcome accepted or killed.
- No periodic narration, no reaction windows, no heartbeat
  theatre. Silence means the system is flowing; it is never
  by itself treated as agent failure.
- Agent liveness is proven by task state transitions and
  check results, not by messages. A stuck task is detected
  by assignment expiry and returns to the queue.

## Message schemas (§7.4)

Where prose is required, it uses a schema:

- PR purpose line, first line of the body, one of:
  `Slice: <outcome> enables <capability>`,
  `Blocker for: <outcome> — <what it unblocks>`, or
  `Critical risk: <risk> — <evidence>`. No purpose line,
  no review: plumbing-only PRs are banned (`05-outcome.md`).
- Blocker line: item — owner seat — need — proposed
  default — age. One line, in structured state.
- Decision line: question — proposed default — cost of
  delay — expiry. Reserved matters never default by
  silence (`20-owner-only.md`).
- Review record: exact head SHA, verdict, evidence level
  (`10-evidence.md`); format home is the review skill.

## Response SLAs by severity (§7.5)

| Severity | Meaning | Response |
|---|---|---|
| P0 | Security, data loss, production | Immediate; interrupts the outcome |
| P1 | Outcome critical path blocked | Same working day |
| P2 | Task blocked, workaround exists | Next digest |
| P3 | Improvement | Ready queue, no SLA |

SLAs bind roles, not individuals, and are measured from
structured timestamps. Coordinator escalation duties are
in `15-coordinator.md`.

## Abolitions (approved decision 16, dated 2026-12-27)

Approved abolition, effective on landing, each replaced
by the mechanism above:

- Coordinator deltas, cure marks and fleet-post reaction
  windows — replaced by event-driven state plus one daily
  digest generated from API state.
- Fixed status cadence (90-minute status, scheduled fleet
  posts) as a liveness proof — replaced by assignment
  expiry and state transitions.
- Silence naming as a coordination tool — replaced by
  stale-task reclamation; no blame or apology artefacts.
- Board-as-state: a board issue may carry reasoning, never
  the only copy of status, assignment or decision state.
