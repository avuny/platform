# Repo memory

Working memory for every agent, not a spec. Where a file here
disagrees with a rule, decision record, plan, or the live board,
that source wins and this file is the bug — fix it in the same PR
that notices. Purpose: no agent rediscovers roster, lanes,
rulings, or traps from chat scroll.

## One home per fact

| Fact | Home | Here |
| --- | --- | --- |
| Standing rules | `.agents/rules/` | pointer only |
| Architecture decisions | `docs/decisions/` | index line |
| Auth divergences/rulings | `docs/decisions/auth-divergence-log.md` | index line |
| Live coordination | Fleet Sync issue #226 (#6 frozen) | dated snapshot |
| Current roster/lanes | `lanes.md` | yes, dated |
| Lessons/traps | `lessons.md` | yes, dated |
| Versioning/changelog/proof | `docs/versioning.md` | index line |
| Decision-17 citations and #83 proof obligations | the sources the pack cites | pointer pack, dated |

Link, never copy. A fact restated here in full will drift; an
index line with a date and a link cannot silently contradict.

## Files

- `board.md` — dated snapshot of queue/roster state plus the
  regeneration recipe. The live board (#226; #6 frozen) always wins.
- `lanes.md` — who owns what now, next train per agent.
- `decisions.md` — index of owner rulings with dates/sources.
- `lessons.md` — what already burned us, newest first.
- `decision-17-citation-pack.md` - what a seat can cite for
  decision 17, and the docs a `#83` proof PR must satisfy. Rules
  nothing; pointers only.
- `d-0009-currency.md` - dated reading of the D-0009 rows that are
  overdue or due, with live sources and proposed dates. Decides nothing.

## Discipline

- Every entry carries its date; undated entries are not trusted.
- Snapshot files state when they were taken and from what.
- Update memory in the PR that changes the fact, not later.
- Budgets: each file here <= 120 lines, enforced by
  `scripts/guidance-check.mjs`. Archive by deleting superseded
  lines; git history is the archive.
- No contact details, secrets, or chat transcripts in memory.
  Cite an owner ruling by date/time, never by pasting messages.
