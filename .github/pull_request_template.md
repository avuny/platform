<!-- Purpose line, first line of the PR body, exactly one of:
     Slice: <criterion> enables <capability>
     Blocker for: <outcome/issue> — <what it unblocks>
     Critical risk: <risk> — <evidence>
     A PR that fits none of these is plumbing-only and does not
     open. -->
Slice: … enables …

## Tier
<!-- Tier definitions and gates: sole home is "Risk tiers
     T0-T3" in .agents/skills/review/SKILL.md §9 (landing in
     #260, next in merge order). Point there; do not copy tier
     text here. Interim, until #260 lands: the §9 dual-records
     gate applies to every PR and the coordinator confirms the
     tier — no self-tiering against a home without tiers. -->
Tier: T?

## Exact head
<!-- Full SHA this body describes. A new head voids prior
     review records and this evidence; update both. -->
Head:

## Plan
<!-- What this PR does, in order. -->

## Criterion evidence
<!-- One line per acceptance criterion: evidence on the exact
     head, citing the level achieved per "Evidence levels,
     never conflated" in .agents/rules/10-evidence.md. -->
- Criterion: — evidence: — level:

## What was run
<!-- Exact commands and results on the exact head. A code read
     is not a pass. -->

## Anti-over-engineering (mechanism PRs only)
<!-- Required when this PR adds a mechanism, rule, seat, or
     automation. Delete this section otherwise. Answer the
     four questions in "Anti-over-engineering test",
     .agents/rules/60-guidance.md, in order; a mechanism that
     cannot answer all four is not adopted. -->
1.
2.
3.
4.

## Deletion named
<!-- What this PR deletes or makes deletable: code, rule,
     process step, manual practice. Write "nothing" explicitly
     if it only adds — additions without a named deletion are
     reviewed as inventory. -->

## Not included
<!-- Explicitly out of scope. -->
