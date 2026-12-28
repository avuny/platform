# Automation runbook

**Status:** approved by Khaled, own voice 2026-12-27 21:23 EET
(decision 16; 20:40 EET relay is history); effective on OS
landing (#255–#259 merged, #260–#264 in order). Automations are added by trigger
only (Phase 6), never ahead of need.
**Scope:** plan §10 — what is automated, on which primitive, and what
trigger justifies adding it. Related runbooks:
[failure modes](failure-modes.md),
[branch protection](branch-protection.md).

Automation supervises flow; the coordinator supervises automation.
Every automation is single-purpose, observable, and deletable without
process collapse.

## Platform-native order

Prefer the hosting platform's built-in mechanisms over custom process,
in this order (plan §2.3):

1. Branch protection
2. Required checks
3. CODEOWNERS
4. Merge queue
5. Labels
6. Projects/boards
7. Issue templates
8. Environments with protection rules
9. CODEOWNERS-required review
10. Auto-merge

This order is a preference order for adoption, not an
enablement schedule.

**Gate position (one statement, all three runbooks):**
decision 16 (Khaled own voice 2026-12-27 21:23 EET) already
superseded D-0009's rejection of risk-tiering: T0 auto-merge
eligible / T1 one record / T2–T3 two records (review skill
§9, sole home) take effect on OS landing; until then dual
records and no auto-merge remain binding. The auto-merge
*setting* stays off until Khaled enables it and the enabled
state is API-verified — eligibility is not enablement.
D-0009 deferrals that stand: CODEOWNERS-required review
2027-02-01, merge queue 2027-01-20.

Custom bots are justified only where the platform has no primitive
(assignment, stale detection, digest generation, duplicate detection)
and must be small, single-purpose, and deletable.

## Automation table (plan §10, 11 rows)

| # | Automation | Primitive | Trigger to add | State on base `84020ab` |
|---|---|---|---|---|
| 1 | Branch protection + required checks | Platform setting | Immediately, always | Not set: `dev`/`main` verified `protected: false` 27 Dec 2026 — see [branch protection](branch-protection.md) |
| 2 | CODEOWNERS path-ownership record | Platform (`.github/CODEOWNERS`) | Immediately (record); required review deferred | File routes to @avuny as placeholder; CODEOWNERS-required review **off**, deferred by D-0009 to 2027-02-01 (bots cannot be CODEOWNERS, U-1) |
| 3 | Merge queue + auto-merge T0/T1 | Platform setting | PR volume >5/day | Trigger already met (~21 merges/day, 21–27 Dec). Merge queue **deferred** to revisit 2027-01-20 (D-0009, stands). T0 auto-merge eligibility approved by decision 16 effective on OS landing; the auto-merge *setting* stays off until Khaled enables it + API-verified |
| 4 | Labels state vocabulary | Platform setting | Immediately, within D-0009 | Assignees + project-board state machine rejected by D-0009 (bots cannot be assignees), revisit 2027-01-09; labels declarative home undecided (U-13); `blocked` and owner-decision labels already exist live |
| 5 | Stale assignment/PR detection | Small bot / scheduled workflow | Assignment expiry exists | Parked until assignment records carry expiry |
| 6 | Duplicate-work detection at intake | Bot on issue/PR open | First duplicate incident | Parked; manual intake check until trigger |
| 7 | Shared-file lock register | Bot + label | First shared-file collision | Parked; register storage undecided (U-2) |
| 8 | Digest generation from API | Scheduled workflow | Immediately (digest is mandatory) | Not built; digest destination undecided (U-4) |
| 9 | Metrics dashboard from API | Scheduled workflow | Immediately | Not built; definitions land with the metrics docs, destination undecided (U-4) |
| 10 | Assignment proposal | Bot | Ready queue >10 tasks | Parked until trigger |
| 11 | Cost accounting per outcome | Bot + provider API | Agent spend material (§12.5) | **Blocked:** no metering source named (U-12); token spend is not in the GitHub API |

Rows marked parked are recorded, not built: a mechanism whose trigger
has not fired does not exist, however elegant. Rows 1–4 and 8–9 are
Phase 1–2 work once the plan is approved; row 11 cannot start until
the owner rules a metering source or descopes it to a budget field.

## Adding an automation

Before adoption, answer in writing (anti-over-engineering test,
plan §2.4):

1. What is the simplest thing that works at current scale?
2. What measurable trigger justifies the next level of complexity?
3. What existing mechanism does it delete or replace?
4. Which of delivery / conflict / coordination / engineering
   experience does it serve, and how will we know?

A mechanism that cannot answer is not adopted. Each addition deletes
at least one manual practice it replaces, and is re-tested at the
quarterly rule review; failing mechanisms are deleted in the same
change that reports them.

## Degradation: automation failure is a P2 blocker

If an automation fails, the system degrades to coordinator-manual
for that function and the failure is raised as a **P2 blocker**
(task blocked, workaround exists — handled by the next digest),
never a silent gap. Concretely:

- The coordinator performs the function manually (assignment, stale
  reclamation, digest, metrics) from API state until the automation
  is restored, and says so in the digest.
- The failure is recorded in structured state with an owner and an
  expiry; a workaround without an expiry becomes the process.
- A failed gate automation (required checks, merge queue) is the
  exception: merges stop rather than proceed ungated. Degrading a
  gate to manual judgement is a gate override, which is
  owner-reserved and recorded with reason and expiry.
- Repeated failure of one automation is evidence at the quarterly
  review that it should be fixed, replaced by a platform primitive,
  or deleted — not worked around forever.

## Secrets for automation

Bot credentials (GitHub App keys, tokens) live in Actions secrets or
the vault, never in repo files, and are settings-only items — see
[branch protection](branch-protection.md) item 7. Each bot holds
least-privilege permissions for its single purpose.
