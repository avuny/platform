# Daily digest workflow

Status: approved — decision 16, Khaled own voice
2026-12-27 21:23 EET (coordinator delta 237, board #226;
20:40 EET relay is history, not the ruling of record);
effective on landing (merge order #256, #257, #255,
then #258–#264).
One digest per day is the owner's whole interface
to flow: outcome, what became usable, blockers with
owners, decisions needed. The owner reads one artefact
per day, not a board.

## Generation

- Generated from API state (issues, labels, PRs, checks,
  registers); the coordinator edits only for judgement.
  A digest claim that disagrees with API state is a
  digest defect, fixed before sending.
- No periodic narration beyond the digest. Between
  digests, notifications fire only on state transitions
  that need action; silence means the system is flowing.

## Schema (verbatim)

```
Outcome: <capability> — <date> — <on track | at risk | blocked>
Usable since yesterday: <staging-verified capabilities, or "none">
Flow: WIP <n>, oldest PR <age>, blocker age <max>, review queue <n>
Budget: cap <cap> — spend <metered spend, or "unmetered">
Blocked: <item> — owner <seat> — needs <decision/action> — proposed default <default> — age
Decisions needed: <one line each, default, cost of delay, expiry>
Coordinator alternate: <named seat, or "HOLE — unnamed">
Next: <next action on the same outcome>
```

"Usable" means staging-verified only; merged-but-unusable
work is reported as none, never rounded up. Forbidden as
progress, in the digest or anywhere: PR, commit, comment,
reaction, or closure counts; agents active; lines of
code; slices per week; feature/plumbing ratios.

## Decision expiry check

Flagged manual until automation exists: nothing surfaces
expired decisions automatically (§9 automatic surfacing
is not built). The coordinator performs this scan by
hand before sending, every day:

1. Scan the [decision queue](decision-queue.md) for items
   past expiry or expiring before the next digest; list
   them under "Decisions needed" with default and expiry.
2. Scan the per-decision files in
   [docs/decisions/](../../docs/decisions/README.md)
   (not the generated `INDEX.md`, which carries no
   expiry fields) for decisions whose expiry or review
   trigger has fired
   (runtime, driver, provider assumptions); surface each
   as a decision needed, never let it lapse silently.
3. Check blocker age against SLA and assignment expiry;
   aged blockers and expired assignments are named with
   owner and age in the schema lines above.

Defaults apply past expiry only where the charter
pre-authorises them; reserved matters never default by
silence (see [decision queue](decision-queue.md)).

## Destination — decision flagged

Undecided, needs Khaled's ruling before automation:
where the digest lives (daily issue, discussion,
committed file, or Pages) and its retention rule. The
generation workflow and its bot credential are platform
settings/secrets, not repo content, and are not created
by this procedure. Until ruled, the coordinator delivers
the digest where Khaled directs and creates no daily
files or issues by default. Metrics reporting shares
this destination decision; do not invent a second home.
