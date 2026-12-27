# Lanes

Status: DRAFT pending Khaled's approval. The repeals below
are proposed, not in force: until Khaled rules and this
lands, the cadence text on `dev` governs. Do not merge or
apply this draft on silence, relay, or precedent.

## Seats and parking

- Core seats: coordinator, slice lead, builders as the
  outcome requires, reviewers, merger (event-driven).
- Seats activate by WIP need, not by agent availability.
  An agent without a task on the active outcome is parked:
  no lanes, no reactions, no heartbeat obligations, no
  speculative preparation.
- Parking is reversible in one assignment. Parked agents
  are an asset (fresh context, review capacity), not a
  problem to solve with invented work. Idle is a valid,
  honest state; nobody is assigned work to stay busy.
- One agent holds one role per outcome. Role changes
  happen between outcomes, never mid-PR.
- Blocked is one line naming blocker, owner, need, and
  proposed default, recorded in structured state.
  Owner-only items escalate per `20-owner-only.md`.

## WIP limits

| Queue | Limit | Rationale |
|---|---|---|
| Global outcomes | 1 | Focus; evidence §1.1 |
| Active slices per outcome | 1 slice lead, ≤3 parallel task streams | Integration cost |
| Open PRs per builder | 1 | Finish before starting |
| PRs awaiting review | ≤ 2× reviewer seats | Review is the bottleneck; excess PRs age and conflict |
| Ready queue | ≤ 2 weeks of tasks | Prevents stale prep inventory |
| Prep/speculative issues | 0 without consumer + expiry date | Inventory decay |

A full queue stops intake. Stopping is the system working.

## Pull assignment and expiry

- Assignment is pull-based from the ready queue, matched
  by capability tags, CODEOWNERS ownership, current load
  (WIP limits above), and conflict locks below.
  Automation proposes; the coordinator confirms exceptions.
- Assignment records: task, agent identity, branch, lock
  set, expected evidence, expiry. Expired assignments
  return to the queue automatically; the context bundle
  transfers with the task.
- Pending decisions, not invented here: the capability-tag
  vocabulary, and CODEOWNERS seat routing (GitHub Apps
  cannot be CODEOWNERS). Until ruled, the coordinator
  records tags and routing explicitly on the assignment.

## Locks, duplicates, branches

- Shared-file locks: tasks declare shared surfaces
  (rules, registries, generated files, root config,
  lockfile). One active lock per surface; queueing is
  visible in structured state. Lock-register storage is
  undecided; until ruled, the assignment record carries
  the lock set and is the register.
- Duplicate detection: intake checks open PRs/issues and
  recent merges for overlapping paths/titles before
  assignment. A duplicate is an assignment failure, not
  a reviewer catch.
- Branch discipline: one task, one branch from the
  integration branch (`dev`), no force-push under review.
  Integration serialises through the merge queue once
  that platform setting is enabled; this rule states the
  discipline, the platform enforces it.
- Ownership: CODEOWNERS maps every path to a seat;
  unowned paths are a defect in the repo, fixed at intake.
- If your work merged, close your own issue with evidence
  linked. Merge is not done for an outcome; done is the
  named workflow completed on staging (evidence rules).

## Priority, dates, kill criteria

Priority order: critical risk (security/data) → active
outcome critical path → blocker removal → everything else
(parked). Every outcome carries a date and a pre-agreed
descope ladder in its outcome record: what is cut first,
second, and what triggers kill. Missing a date triggers
the ladder automatically; re-planning requires owner
approval. Nothing is kept alive by sunk cost.

## DRAFT repeals — pending Khaled

Proposed for repeal on approval, replaced by structured
state, event-driven exceptions, and one daily digest:

- "Never idle on a gate" (owner ruling 2026-12-22) and
  its duty to prep around every gate.
- "Next train starts before the current issue closes."
- Status at least every 90 minutes, silence-over-90-minutes
  naming, and lane reassignment for silence.
- The 10-minute watch/reaction cadence on Fleet Sync and
  open PRs, and reaction-shape status posts.

Silence would then mean the system is flowing, never
agent failure; liveness is proven by task state
transitions and check results, not messages. Review and
blocker events still require action under their SLAs.
Incident record for the old rule: `docs/memory/lessons.md`
(2026-12-22) — history, not authority, once repealed.

## Commits, versions, review

- Commit scope names the product/package: `feat(workout):`,
  `fix(sync):`. One scope per commit; shared change = own PR.
- Version bumps follow proof, never precede it: full gate
  merged to `dev` first, then a separate bump PR. A bump
  is version + changelog entry + proof links, or no merge;
  partial pass = partial bump. `docs/versioning.md`
- Review (checklist, merge gate, external advisory):
  `.agents/skills/review/SKILL.md` — sole binding home,
  pointers only elsewhere. Author never reviews or merges
  own work.
