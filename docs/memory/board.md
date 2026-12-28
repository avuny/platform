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
27 Dec, nine more on 28 Dec and the OS train merged-all, so that
each pass's own press is counted by the next one rather than
left out. Git history holds the rest.
**Live state is Fleet Sync issue #226 and the PR list; this file
is a dated cache, never authority.** (#6 is frozen at 2,482
comments; read #226.) If they disagree, fix this file.

Regenerate: open PRs to `dev` with head/CI; open issues with
agent labels; newest #226 comments for assignments/blockers.

## Open PR queue (as at the 28 Dec 06:10 pass)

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

dev `e59ced7b` at this correction (was `35c11653` at the 21:10 pass,
`84020ab6` at 16:10, `e632cc46` at 11:10, `04956c5f` at 06:10
on 27 Dec — read the live tip, not this line) — merged is not
shipped; no tag/release without Khaled.

**Merged since the rows above:** eighteen more PRs landed
after #191/#190 — #193-#195, #198, #200, #201, #203-#207,
#212, #213, #218, #220-#223 — 27 in all for 26 Dec. Not
restated row by row: a list of merges is stale by the next
press, so read `git log --oneline` and the live board
instead. What survives from them is below.

**Merged 27 Dec:** twenty-six — #229, #230, #234, #236, #237, #238, #239, #240, #241, #243, #244, #245, #247, #248 (009, `dcbff25f`), #249, #250, #251, #252, #253, #254, #175, #265 (009, `046e82c4`), #266 (038, `0036b2f3`), #267 (015, `35c11653`), #257 (`0d37a6d7`) and #268 (009, `75c29175`). The 21:10 pass wrote twenty-four because #268 (21:16 EET) and #257 (22:26 EET) both landed after it read; they are counted here, which is the rule this file works to.
Presses, read from `merged_by` per PR: 005 fourteen (#230/#236/#237/#238/#239/#240/#245/#247/#248/#249/#250/#254/#265/#268), 033 nine (#229/#175/#241/#243/#251/#252/#253/#266/#267), 025 three (#234/#244/#257) — twenty-six presses for twenty-six merges. Each pass records its predecessors' presses and the next pass records its own; that is why #268 is here and why this head cannot count itself.

**Merged 28 Dec (to 06:10 EET):** nine — #256 (037, `170b20f6`, 00:38), #255 (037, `6abd3f09`, 02:04), #258 (037, `afc41dce`, 02:20), #259 (037, `c0e964a3`, 04:17), #260 (037, `5a3684b3`, 05:11), #261 (037, `7473ea37`, 05:11), #262 (037, `48345c28`, 05:58), #263 (037, `b0647e17`, 05:59), #264 (037, `e59ced7b`, 05:59).
Presses, read from `merged_by` per PR: 033 five (#260/#261/#262/#263/#264), 005 three (#256/#255/#258), 039 one (#259) — nine presses for nine merges, every one non-author, every one on dual exact-head APPROVED records with green CI at the pressed head.
**Decision-16 OS PRs #255–#264 are merged-all** — #257 on 27 Dec at 22:26 EET, the other nine today, the last three inside one minute at 05:58–05:59 EET. That is a merged state, recorded as fact. It is **not** a verification that the decision itself reached this fleet in Khaled's own words: the 20:42 undraft on 27 Dec rested on a board post quoting him, and this file still does not treat a relay as his voice. What changed is that the code is on `dev`; what the ruling was, and whether it was given, is not something a merged PR can establish.
Open PRs (as at the 28 Dec 06:10 pass, cured at 06:30 on 005's record): three — #269 `7f2aa593` (011) ready/clean, triple APPROVED 033 + 005 + 025 at exact head, verify + Postgres + captures green, **press held on Khaled's decision 17** (Maestro capture-only); #179 `ec9250a9` (032) ready/clean/green, **capture-held** via #269 and decision 17, with **no APPROVED review at that head** — the dual pairs at `6f67e9e3` (005 6514373100 + 033 6514397715) and `c2372939` (005 6510435527 + 033 6510444369) are **void by head moves**, exactly as the #179 row above says, and **fresh dual exact-head records are owed at whatever head the captures land on**; #246 `80571d8a` (037) draft and **dirty** against `dev`, held on Gate G0 / D-0007 — it restacks over current `dev` the cycle Gate G0 rules, or is closed and replaced, never parked dirty.
Closures 27 Dec: #228, #232, #163, #162, #174. Closures 28 Dec at this pass: **none** — the OS train's nine merges owe closures (037, due 06:32 EET) rather than carrying them, and a merge is not a closure.
`dev` went red at `6f3e1fb6` (Postgres, jobs truncate interleaving) and green again at `84020ab6` via #254; it is `e59ced7b` now with verify and Postgres green at that head — a live reading, not a standing fact.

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
