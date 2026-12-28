# Lane workflow

Status: approved — decision 16, Khaled own voice
2026-12-27 21:23 EET (coordinator delta 237, board #226;
20:40 EET relay is history, not the ruling of record);
effective on landing (merge order #256, #257, #255,
then #258–#264).
Interim: board duties on #226 govern until structured
state exists (`55-state.md`); abolitions bite only then.
Binding lanes rule: [50-lanes](../rules/50-lanes.md).

## 1. Context bundle

Every task carries a bundle a fresh agent can start from
alone:

- Issue body and every comment; the outcome criterion the
  task closes (see [outcome](outcome.md)).
- Root `AGENTS.md`, the nearest nested `AGENTS.md`, and
  linked rules, decisions, and specs.
- Assignment record: agent identity, branch, lock set,
  expected evidence and its level, expiry.
- Evidence so far, if the task was reclaimed (step 7).

If a fresh agent cannot reach productive work from the
bundle alone, fix the bundle — do not blame the agent.

## 2. Intake checks, before assignment

- Duplicate check: open PRs/issues and recent merges for
  overlapping paths/titles. A duplicate found later is an
  assignment failure, not a reviewer catch.
- Shared surfaces declared (rules, registries, generated
  files, root config, lockfile); one active lock per
  surface, queueing visible in structured state.
- Every touched path has an owner; unowned paths are a
  defect fixed at intake.
- WIP limits have room (see [50-lanes](../rules/50-lanes.md));
  a full queue stops intake.
- PR purpose is statable in one line: `Slice: … enables …`,
  `Blocker for: …`, or `Critical risk: …`. Plumbing-only
  work enters only as a named blocker or critical risk.

## 3. Pull assignment

- Agents pull the next ready task when a seat frees;
  nobody is assigned work to stay busy. No ready task on
  the active outcome means parked — a valid, honest state
  with no heartbeat or reaction obligations.
- Matching: capability tags, CODEOWNERS ownership, current
  load, conflict locks. Automation proposes; the
  coordinator confirms exceptions.
- Record the assignment in structured state: task, agent
  identity, branch, lock set, expected evidence, expiry.
  State that exists only in a comment does not exist;
  comments carry reasoning and evidence links only.

## 4. Build

- One task, one branch from `dev`, no force-push under
  review. Bounded diff: target ≤400 changed lines, hard
  review at 800; larger work is split, never assigned whole.
  Flagged manual: no automated diff-size check exists;
  the author checks the diff size before opening the PR
  and the coordinator checks it at intake, until a check
  is built and verified — do not claim platform enforcement.
- Status is state transitions (issue/labels/checks), not
  periodic narration. Notifications fire on transitions
  that need action: review requested, gate failed, blocker
  aged past SLA, decision needed.
- Blocked: one line — item, owner, need, proposed
  default — in structured state. Owner-only items go to
  the [decision queue](decision-queue.md).

## 5. Pull request

PR against `dev` with: purpose line (step 2), plan,
criterion evidence, exact commands and results on the
exact head, evidence level achieved, and what was not
proven. Evidence levels are never conflated:
unit/integration, persisted E2E, capture, staging,
production (see [10-evidence](../rules/10-evidence.md)).

## 6. Review and merge

Independent exact-head review per the
[review skill](../skills/review/SKILL.md) — sole binding
home for the merge gate. A new head voids prior review
records. Author never reviews or merges own work.

## 7. Expiry and reclaim

- An assignment that expires, or shows no state transition
  within its task budget, returns to the ready queue.
  Flagged manual: no automation does this yet — the
  coordinator performs the return by hand at each digest
  expiry check until it is built and verified. The
  context bundle (issue, branch, evidence so far)
  transfers with it.
- No blame protocol, no apology artefacts. Repeated expiry
  on a task class triggers task-size recalibration: split
  smaller, never exhort harder.

## 8. Definition of done

- Task done: its criterion evidence is merged and the
  author closes their own issue with merged evidence linked.
- Outcome done is stricter and lives in
  [outcome](outcome.md): a person completes the named
  workflow on staging and the evidence is recorded.
  Merge alone never closes an outcome.
