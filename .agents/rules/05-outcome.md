# Outcome

> Approved 2026-12-27 (decision 16, Khaled 2026-12-27
> 21:23 EET own voice); effective on landing. Where this file
> conflicts with existing fleet rules, the existing rules
> govern until this lands; on landing this file governs.
> Sibling parts effective when their PR lands (#256, #257
> before #255, then #258–#264).

## What the evidence forbids (§1.2)

- Coordination by comment volume: narration grows with agents,
  outcome throughput does not.
- Uniform review depth: reviewer attention is the bottleneck
  above roughly five agents; tier it (see `10-evidence.md`).
- Activity quotas: any countable artefact becomes the target.
- Convention-only gates: unprotected branches plus written
  rules produce unenforced rules; enforce by platform.
- Consumer-less foundation: inventory built ahead of use rots
  while its design assumptions move.

## Principles (§2.1)

1. Outcome over activity: progress is a user capability usable
   on staging; everything else is inventory or overhead.
2. WIP limits over headcount: throughput is set by work in
   progress and review capacity, not agent count.
3. Pull, not push: agents pull the next ready task when a seat
   frees; nobody is assigned work to stay busy. Idle is honest.
4. Automation over narration: if a machine can know it, a
   machine records it; agents write decisions and evidence.
5. Machine-readable state: status lives in issues, labels,
   projects, checks and registers, never only in prose.
6. Least privilege: minimum permission, minimum time, every
   actor including owner, coordinator and bots.
7. Small blast radius: bounded tasks, diffs and permissions;
   one agent error is containable by construction.
8. Separation of duties: author, reviewer, merger, coordinator
   and owner are distinct; nobody grades or waives own work.
9. Evidence levels are labelled and never substituted
   (see `10-evidence.md`).
10. Every rule earns its place: serve delivery, conflict
    prevention or engineering experience, or be deleted.

## Optimisation order (§2.2)

When targets conflict, in order: delivery (capabilities to
staging, then production); no conflict (no duplicate work,
collisions, identity confusion, silent divergence);
coordination (the minimum that keeps the first two true);
engineering experience (start in minutes, know what done
means, no ceremony waits).

## Platform-native first (§2.3)

Prefer platform primitives in this exact order:
1. branch protection; 2. required checks; 3. CODEOWNERS (file);
4. merge queue; 5. labels; 6. projects/boards;
7. issue templates; 8. environments with protection rules;
9. CODEOWNERS-required review (enforcement of 3); 10. auto-merge. Custom
bots only where the platform has no primitive, and then
small, single-purpose and deletable.

## One global outcome (§5.1)

Exactly one product outcome is in flight across the
repository. A second starts only when the first is accepted
on staging or formally killed by the owner. Foundation work
enters only as a named dependency of the active outcome or a
verified critical risk, with a named consumer. Books-first
boundaries in `30-boundaries.md` still govern how that
dependency is built; this rule governs whether it starts.

## Runaway generation ban (§12.4)

- No plumbing-only PRs: standalone tests, docs or refactors
  land only as a named blocker for the active outcome or a
  verified critical risk, stated in the PR purpose line
  (schema in `55-state.md`).
- Consumer-less code carries an expiry date or does not land.
- WIP limits and the outcome gate at intake throttle
  generation to review capacity, never the reverse.

## Forbidden anti-metrics (§11)

Never targets, never reported as progress: PR count, commit
count, comment count, reaction count, closures per day,
agents active, lines of code, slices per week,
feature/plumbing ratios. Diagnostic denominators only.
Progress is capabilities accepted on staging, lead time,
blocker age and escaped defects.
