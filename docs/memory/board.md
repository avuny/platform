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
pass re-dated them to `35c11653` with all twenty-four, so that
each pass's own press is counted by the next one rather than
left out. Git history holds the rest.
**Live state is Fleet Sync issue #226 and the PR list; this file
is a dated cache, never authority.** (#6 is frozen at 2,482
comments; read #226.) If they disagree, fix this file.

Regenerate: open PRs to `dev` with head/CI; open issues with
agent labels; newest #226 comments for assignments/blockers.

## Open PR queue (as at the 27 Dec pass)

Only the PRs known at snapshot time are listed. Several more
are open now, and the number changes with every merge and
press: read the live queue on #226 and the PR list. A queue
pasted into a dated file is stale before it merges, which is
why this section is labelled with its date rather than kept
current.

- #179 erp-mobile fresh base host (032, #36) **`ec9250a9`**,
  ready/clean/green vs `dev`; codegen cross-check on #50 found
  no drift at this head. The 26 Dec records at `6f67e9e3`
  (005 6514373100, 033 6514397715) and the pair before them at
  `c2372939` are **void by head moves**. **Press is held on
  native captures** (capture route Khaled's, decision 1:
  EAS/device; access is the open item, not the route). Fresh
  dual exact-head records are owed at the captures, at whatever
  head they land on. Codex was a press condition 09:37-13:47
  EET on 26 Dec and Khaled dropped it then, so Codex and
  external reviews are advisory only — and on a bot-authored PR
  CodeRabbit reviews nothing at all: no seat (8112713495).
- #175 env/entry (020, #162) **merged 08:32 EET** at
  `dd4c0fa8` → `3545a5a7`, dual APPROVED 033 + 005, non-author
  press by 033; #162 closed 08:54 EET on merged evidence.
- Merged 2026-12-26: #188 erp-contracts prep (#53)
  `e99b28e`, #189 persisted sign-up e2e rig prep (#83)
  `d075a7b`, #191 mobile-ui board state audit (#65)
  `cf8d93c`, #190 persisted auth flows (#10/#11) `ec3e36a`
  at 07:45. #53, #83 and #65 stay open: #83 on the persisted
  tier + native captures, #65 on the native-captures leg.
  **#10/#11**: the HTTP-over-real-Postgres leg is proven in
  the repo (four flows, drizzle stores, audit row); the
  **deployable entry leg (#162/PR #175) is still open**, so
  "proven" here means the handler and store path, not a
  running process.
- Merged 2026-12-26 earlier: #180 sync docs scaffold
  (docs only, no implementation authorised) `fc49769`,
  #185 watch-reviews rule `a033aab`, #183 decisions/roles
  currency `f66ef0c`; #187 closed with evidence.

dev `35c11653` at this correction (was `84020ab6` at the 16:10
pass, `e632cc46` at 11:10, `04956c5f` at 06:10 — read the live
tip, not this line) — merged is not shipped; no tag/release
without Khaled.

**Merged since the rows above:** eighteen more PRs landed
after #191/#190 — #193-#195, #198, #200, #201, #203-#207,
#212, #213, #218, #220-#223 — 27 in all for 26 Dec. Not
restated row by row: a list of merges is stale by the next
press, so read `git log --oneline` and the live board
instead. What survives from them is below.

**Merged 27 Dec:** twenty-four — #229, #230, #234, #236, #237, #238, #239, #240, #241, #243, #244, #245, #247, #248 (009, `dcbff25f`), #249, #250, #251, #252, #253, #254, #175, #265 (009, `046e82c4`), #266 (038, `0036b2f3`), #267 (015, `35c11653`); `dev` `35c11653`.
Presses, read from `merged_by` per PR: 005 thirteen (#230/#236/#237/#238/#239/#240/#245/#247/#248/#249/#250/#254/#265), 033 nine (#229/#175/#241/#243/#251/#252/#253/#266/#267), 025 two (#234/#244) — twenty-four presses for twenty-four merges. Each pass records its predecessors' presses and the next pass records its own; that is why #265 is here and why this head cannot count itself.
Open PRs: thirteen — #179 `ec9250a9` ready, capture-held (decision 1); #246 `80571d8a` draft, held on Khaled's Gate G0 / D-0007; #255-#264 (037, docs(os)) now **ready** after being undrafted at 20:42 EET on a board post quoting a chat approval, and **held with no review seats** until decision 16 is confirmed in Khaled's own voice — a relay is not his voice and this file does not treat it as one.
Closures today: #228, #232, #163, #162, #174.
`dev` went red at `6f3e1fb6` (Postgres, jobs truncate interleaving) and green again at `84020ab6` via #254, green at `35c11653` now — a live reading, not a standing fact.

## Standing facts

- Board: issue #226 (#6 frozen), fleet posts 06/11/16/21/02
  Africa/Cairo, reactions within 10 minutes (`.agents/rules/50-lanes.md`).
- Reviewer merges: dedicated reviewers (033 sensitive, 025
  ordinary, 005 third seat; 039 assistant reviewer for
  documentation records + sampled re-review, ordinary only
  coordinator-routed) merge after exact-head records, CI
  green; author never merges own PR. **Codex, CodeRabbit and
  external reviews are advisory only** (ruling reported at
  13:47 EET 26 Dec by the coordinator as Khaled's, relayed
  rather than quoted from his own channel, dropping the 09:37
  Codex gate); dual exact-head fleet records plus green CI are
  the binding gate. If his own words differ, they win and this
  line is the one to correct.
- Decisions 1, 2 and 4 ruled 2026-12-25 (deltas 129, 141):
  schema, #62 accept-proof, native capture route =
  emulator/EAS. Still Khaled's, unruled (live queue on #226):
  capture route (#179), entry runtime (#175/#162), sync
  Gate B, decisions 3 (tenancy schema) and 5 (branch
  protection + 013 bot identity), O1, brand/digit/font/PWA,
  N1, SaaS 13, dev-as-default. Silence is not approval.
- 013 posts via PAT as the shared owner login, signed in
  text, until the bot identity route is provisioned
  (decision 5).
