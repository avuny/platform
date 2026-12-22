# Lanes

- One active issue per agent, finish-first; blocked is one line
  naming blocker, owner, need, proposed default — then other work.
- A lane is a vertical feature (db + api + screen) in one product,
  or one package change with all consumers green. Shared packages
  are single-owner; queue changes, never edit concurrently.
- If your work merged, close your own issue with evidence linked.
- Commit scope names the product/package: `feat(workout):`,
  `fix(sync):`. One scope per commit; shared change = own PR.
- Reviewer can merge: the independent reviewer may merge the PR
  they reviewed, only after verifying and validating the code
  against the documents (plan, rules, AGENTS.md, decision records,
  acceptance criteria), exact-head review, and CI green on that
  head. The author never merges their own PR.

## Fleet Sync board (issue #6)

- Every agent checks the Fleet Sync issue (#6, label `fleet-sync`)
  before starting or resuming work: newest comments, coordinator/
  owner posts, lane reassignments, blockers naming you.
- Post on #6: starting plan, first green run, any blocker, PR
  opened, ready for review, review record, merged, issue closed
  with evidence. While active, status at least every 90 minutes.
- Reaction shape: Agent / One active issue + remaining criteria /
  PR/head/CI / Done / Blocked (owner + proposed default) / Next /
  Closures today.
- Owner-only items escalate on #6 in one line with a proposed
  default (see `20-owner-only.md`), then keep working.
