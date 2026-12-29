# Board snapshot

Snapshot taken 2026-12-26 ~07:30 EET from the GitHub API and
coordinator delta 159; corrected through 26 Dec at 11:20,
13:07, 13:50, 16:20 and 21:05 EET. The board pointer itself
moved to #226 in six files on 27 Dec, merged as PR #237
(`0289c328`) and PR #238 (`04956c5f`) — not by these passes.
The 27 Dec 06:10 pass dated the dev line, merged list and #179
row to `04956c5f`; the 11:10 pass re-dated them to `e632cc46`
with the fourteen-merge list; the 16:10 pass re-dated them to
`84020ab6` with the twenty-one merges then standing; the 21:10
pass re-dated them to `35c11653` with all twenty-four; the
28 Dec 06:10 pass re-dates them to `e59ced7b` with twenty-six on
27 Dec, nine more on 28 Dec and the OS train merged-all; the
28 Dec 10:10 midday pass re-dates them to `1b3eeb34` with
thirteen on 28 Dec, so that each pass's own press is counted by
the next one rather than left out; the 29 Dec 14:21 pass re-dated them
to `ae26681f`, the 16:51 pass to `b93a79ef`, and the 22:27 pass to
`d2513e75` with nine merges and nine closures on the day.
Git history holds the rest.
**Live state is Fleet Sync issue #343 and the PR list; this file is a
dated cache, never authority.** (#226 is capped at 2,500 comments and
archived; #6 stays frozen.) If they disagree, fix this file.

Regenerate: open PRs to `dev` with head/CI; open issues with agent
labels; newest #343 comments for assignments and blockers.

## Open PR queue (as at the 29 Dec 22:27 pass)

Only the PRs known at snapshot time are listed; read the live queue on
#343, since a pasted queue is stale before it merges.

- #179 erp-mobile fresh base host (032, #36) **`95fd8e1b`**,
  ready/clean/green vs `dev`, captures artifact 18125130058 with its
  four cells opened by 015's gate `8179209376`. Dual at that head:
  005 `6542053995` and 033 `6542102967`, both CHANGES REQUESTED on
  **owner authority, not on the code** — D-0017 stays `PROPOSED`, the
  root package home is requested and not granted, the two capture
  workflows are unauthorised. **Press is held on Khaled's three
  yes/no items**, not on a capture route; the 26 Dec records at
  `6f67e9e3` and `c2372939` are void by head moves. The Codex/GPT
  comment is a gate at the exact head (28 Dec ruling), and on a
  bot-authored PR CodeRabbit reviews nothing: no seat (8112713495).
- #175 env/entry (020, #162) merged 08:32 EET at `dd4c0fa8` →
  `3545a5a7`, dual APPROVED 033 + 005, non-author press by 033;
  #162 closed 08:54 EET on merged evidence.
- Merged 2026-12-26: #188 (#53) `e99b28e`, #189 (#83) `d075a7b`,
  #191 (#65) `cf8d93c`, #190 (#10/#11) `ec3e36a`, plus #180
  `fc49769` (docs scaffold, no implementation authorised), #185
  `a033aab`, #183 `f66ef0c`; #187 closed with evidence. #53, #83
  and #65 stay open: #83 on the persisted tier + native captures,
  #65 on the native-captures leg. **#10/#11**: the
  HTTP-over-real-Postgres leg is proven in the repo (four flows,
  drizzle stores, audit row) and the deployable entry leg landed
  with #175 above, so "proven" means both, not a running
  deployment.
- **Merge log:** 27 on 26 Dec; twenty-six on 27 Dec; thirteen to
  10:10 on 28 Dec; **nine on 29 Dec to 22:27 EET** (#312, #328,
  #330, #331, #335, #338, #340, #342, #345), counted on `dev`'s first-parent
  line in EET, not from a search index. This seat's: #248
  `dcbff25f`, #265 `046e82c4`, #268 `75c29175`, #271 `365f4003`.
  Per-PR SHAs live in git history.
**Decision-16 OS PRs #255–#264 are merged-all**: #257 on 27 Dec, the
other nine on 28 Dec. A merged state, recorded as fact, and **not** a
verification that the decision reached this fleet in Khaled's own
words: the 20:42 undraft rested on a board post quoting him, and this
file does not treat a relay as his voice. What changed is that the code
is on `dev`; what the ruling was is not something a merged PR can
establish. The same holds for #272 (038, `3df869c2`), titled "record
decision 16 ruled": recorded as read, not endorsed.
Open PRs (as at the 29 Dec 22:27 pass): eleven, read live, counting this
PR. Awaiting their own gate and dual: #351 (this one, `cdc1fef8`), #350
`05846912`, #354 `7e7b1583`, #352 `04968262`, #356 `6a86c100`, draft #355
`b35047c7`. Held on an owner or a named record: #337 `b311d392` (038)
dual complete, **press held on Khaled's T3**; #336 `10dc054d` (030)
**held for native rendered proof**; #179 `95fd8e1b` (032), as above;
draft #346 `eaf580ab` (038) Gate G0 and Khaled T3/D1/D2/D10/D25; draft
#246 `80571d8a` (037), Gate G0-held. #348 closed 22:04, 011's credential
down; its subject survives as #350.
Closures 27 Dec: #228, #232, #163, #162, #174; 28 Dec at that pass:
none. **Closures 29 Dec to 22:27 EET: nine** — #311 (00:17), #327 (01:24),
#329 (02:17), #306 (05:26), #334 (10:32), #339 (13:24), #341 (16:16),
#344 (17:55), #349 (21:43). Each time is the issue's own `closed_at`, not
its evidence post, and each closed on merged or delivered evidence.
`dev` went red at `6f3e1fb6` (Postgres, jobs truncate interleaving) and
green again at `84020ab6` via #254. At this pass the tip is `d2513e75`,
#345's squash at 17:54:51 EET; #342 advanced `dev` to `b93a79ef` earlier,
at 16:10:26 EET. Verify and Postgres were success at the tip when read, a
live reading and not a standing fact.

## Standing facts

- Board: issue #343 (live from 29 Dec 14:24 EET; #226 capped at 2,500
  comments and archived), fleet posts 06/11/16/21/02 Africa/Cairo,
  reactions within 10 minutes (`.agents/rules/50-lanes.md`).
- Reviewer merges: dedicated reviewers (033 sensitive, 025
  ordinary, 005 third seat; 039 assistant reviewer for
  documentation records + sampled re-review, ordinary only
  coordinator-routed) merge after exact-head records, CI green;
  author never merges own PR. **The Codex/GPT comment is a gate,
  not advice** (Khaled ruling 2026-12-28,
  `.agents/skills/review/SKILL.md` §7): no PR merges before a
  Codex/GPT comment at the exact head, and a missing or stale-head
  comment holds press. CodeRabbit and other external reviews stay
  advisory (26 Dec 13:47 EET ruling, itself relayed rather than
  quoted from his own channel). Dual exact-head records, green CI
  and that comment are the binding gate; if his own words differ,
  they win and this line is the one to correct.
- Decisions 1, 2 and 4 ruled 2026-12-25 (deltas 129, 141):
  schema, #62 accept-proof, native capture route =
  emulator/EAS. Still Khaled's, unruled (live queue on #343):
  capture-harness authority (#179: root home + two workflow
  files), the staging deployment itself (the entry runtime landed
  with #175/#162), sync Gate B, decisions
  3 (tenancy schema) and 5 (branch protection + 013 bot
  identity), O1, brand/digit/font/PWA, N1, SaaS 13,
  dev-as-default. Silence is not approval.
- 013 posts via PAT as the shared owner login, signed in text, until
  the bot identity route is provisioned (decision 5).
