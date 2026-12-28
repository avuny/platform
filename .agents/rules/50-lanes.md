# Lanes

Status: Approved (decision 16, Khaled 2026-12-27 20:40 EET); effective on landing. The repeals
below apply on landing: until this lands, the cadence text on `dev` governs; on landing, the
repeals apply. Sibling parts effective when their PR lands (merge order #256, #257 before #255,
then #258–#264). Do not apply this before landing on silence or precedent.

## Lane definition, seats and parking

- A lane is a vertical feature (db + api + screen) in one product, or one package change with all
  consumers green. Shared packages are single-owner; queue changes, never edit concurrently.
- Core seats: coordinator, slice lead, builders as the outcome requires, reviewers, merger (event-
  driven). Seats activate by WIP need, not agent availability. An agent without a task on the active
  outcome is parked: no lanes, reactions, heartbeat obligations, or speculative preparation. Parking
  is reversible in one assignment; parked agents are fresh context and review capacity, not a
  problem to solve with invented work. Idle is a valid, honest state.
- One agent holds one role per outcome; role changes happen between outcomes, never mid-PR. Blocked
  is one line naming blocker, owner, need, and proposed default, in structured state. Owner-only
  items escalate per `20-owner-only.md`.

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

- Assignment is pull-based from the ready queue, matched by capability tags, CODEOWNERS ownership,
  current load (WIP limits above), and conflict locks below. Automation proposes; coordinator
  confirms exceptions.
- Assignment records: task, agent identity, branch, lock set, expected evidence, expiry. Expired
  assignments return to the queue automatically; the context bundle transfers with the task.
- Pending decisions, not invented here: capability-tag vocabulary, and CODEOWNERS seat routing
  (GitHub Apps cannot be CODEOWNERS). Until ruled, the coordinator records tags and routing on the
  assignment.

## Locks, duplicates, branches

- Shared-file locks: tasks declare shared surfaces (rules, registries, generated files, root config,
  lockfile). One active lock per surface; queueing is visible in structured state. Shared-package
  changes queue behind the single owner the same way, never concurrent edits. Lock-register storage
  is undecided; until ruled, the assignment record carries the lock set and is the register.
- Duplicate detection: intake checks open PRs/issues and recent merges for overlapping paths/titles
  before assignment. A duplicate is an assignment failure, not a reviewer catch.
- Branch discipline: one task, one branch from the integration branch (`dev`), no force-push under
  review. Integration serialises through the merge queue once that platform setting is enabled; this
  rule states the discipline, the platform enforces it.
- Ownership: CODEOWNERS maps every path to an entry (a routing placeholder while bot seats
  cannot be named owners, U-1); a path with no entry is a defect in the repo, fixed at
  intake. If your work merged, close your own issue with evidence linked. Merge is not done for an
  outcome; done is the named workflow completed on staging (evidence rules).

## Review routing, cover, press/hold

- Routing: the coordinator routes each PR to independent reviewers by risk tier and CODEOWNERS
  ownership, recording routing in structured state (seat routing is blocked on the CODEOWNERS/bot
  limitation above, so the record names the seats until ruled).
- Cover: every routed review names a cover reviewer. If the primary is unavailable past the review
  SLA, cover takes the exact-head review without re-routing delay; cover is never the author, and
  the record names who actually reviewed which head.
- Press/hold: press only when all gates pass on the exact head; a hold is never silent — it names
  blocker, owner, proposed default and expiry in structured state. Current press/hold practice
  governs until the merge queue exists (deferred under D-0009, revisit 2027-01-20); gates plus merge
  queue then replace press/hold decisions. No auto-merge until separately ruled and enabled as a setting.

## Board successor and freeze

- Current: Fleet Sync #226 is the successor board; #6 is frozen history. Check #226 before starting
  or resuming work until the approved sibling state replacement (#255) lands; on its landing
  structured state governs.
- Freeze procedure: when a board freezes (comment limit or unusable), the coordinator opens the
  successor, posts the successor pointer on the old board and the carry-over (open blockers,
  decisions, assignments) on the successor; the old board becomes read-only history, never edited to
  carry live state again.
- Approved (decision 16), effective when sibling PR #255 lands: structured state replaces the
  board as state home; a board then carries reasoning only, never the only copy of status.

## Priority, dates, kill criteria

Priority order: critical risk (security/data) → active outcome critical path → blocker removal →
everything else (parked). Every outcome carries a date and a pre-agreed descope ladder in its
outcome record: what is cut first, second, and what triggers kill. Missing a date triggers the
ladder automatically; re-planning requires owner approval. Nothing is kept alive by sunk cost.

## Approved repeals — effective on landing (decision 16)

Repealed on landing, replaced by structured state, event-driven exceptions, and one
daily digest: "never idle on a gate" (owner ruling 2026-12-22) and prepping around every gate; "next
train starts before the current issue closes"; status at least every 90 minutes, silence naming,
lane reassignment for silence; the 10-minute watch/reaction cadence on Fleet Sync and open PRs,
including the watch/cure duty itself (Khaled 2026-12-25) — repeal must name that duty, and
review/blocker events still require action under their SLAs; reaction-shape status posts. Silence
then means the system is flowing, never agent failure; liveness is proven by task state
transitions and check results, not messages. Incident record for the old rule:
`docs/memory/lessons.md` (2026-12-22) — history, not authority, on landing.

## Commits, versions, review

- Commit scope names the product/package: `feat(workout):`, `fix(sync):`. One scope per commit;
  shared change = own PR.
- Version bumps follow proof, never precede it: full gate merged to `dev` first, then a separate
  bump PR. A bump is version + changelog entry + proof links, or no merge; partial pass = partial
  bump. `docs/versioning.md`
- Review (checklist, merge gate, external advisory): `.agents/skills/review/SKILL.md` — sole binding
  home, pointers only elsewhere. Author never reviews or merges own work.
