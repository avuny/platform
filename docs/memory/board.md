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
the next one rather than left out — this head's press is the one
the next pass will count. Git history holds the rest.
**Live state is Fleet Sync issue #226 and the PR list; this file
is a dated cache, never authority.** (#6 is frozen at 2,482
comments; read #226.) If they disagree, fix this file.

Regenerate: open PRs to `dev` with head/CI; open issues with
agent labels; newest #226 comments for assignments/blockers.

## Open PR queue (as at the 28 Dec 10:10 midday pass)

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

dev `1b3eeb34` at this correction (was `89d97fd1` after #273 at
08:46, `3df869c2` after #272 at 07:42, `e59ced7b` at the 06:10
pass, `35c11653` at the 21:10 pass, `84020ab6` at 16:10,
`e632cc46` at 11:10, `04956c5f` at 06:10 on 27 Dec — read the
live tip, not this line); main `911c6bb4` unmoved. Merged is not
shipped; no tag/release without Khaled.

**Merged since the rows above:** eighteen more PRs landed
after #191/#190 — #193-#195, #198, #200, #201, #203-#207,
#212, #213, #218, #220-#223 — 27 in all for 26 Dec. Not
restated row by row: a list of merges is stale by the next
press, so read `git log --oneline` and the live board
instead. What survives from them is below.

**Merged 27 Dec:** twenty-six — #229, #230, #234, #236, #237, #238, #239, #240, #241, #243, #244, #245, #247, #248 (009, `dcbff25f`), #249, #250, #251, #252, #253, #254, #175, #265 (009, `046e82c4`), #266 (038, `0036b2f3`), #267 (015, `35c11653`), #257 (`0d37a6d7`) and #268 (009, `75c29175`). The 21:10 pass wrote twenty-four because #268 (21:16 EET) and #257 (22:26 EET) both landed after it read; they are counted here, which is the rule this file works to.
Presses, read from `merged_by` per PR: 005 fourteen (#230/#236/#237/#238/#239/#240/#245/#247/#248/#249/#250/#254/#265/#268), 033 nine (#229/#175/#241/#243/#251/#252/#253/#266/#267), 025 three (#234/#244/#257) — twenty-six presses for twenty-six merges. Each pass records its predecessors' presses and the next pass records its own; that is why #268 is here and why this head cannot count itself.

**Merged 28 Dec (to 10:10 EET):** thirteen — #256 (037, `170b20f6`, 00:38), #255 (037, `6abd3f09`, 02:04), #258 (037, `afc41dce`, 02:20), #259 (037, `c0e964a3`, 04:17), #260 (037, `5a3684b3`, 05:11), #261 (037, `7473ea37`, 05:11), #262 (037, `48345c28`, 05:58), #263 (037, `b0647e17`, 05:59), #264 (037, `e59ced7b`, 05:59), #271 (009, `365f4003`, 07:37), #272 (038, `3df869c2`, 07:42), #273 (011, `89d97fd1`, 08:46), #275 (011, `1b3eeb34`, 10:01).
Presses, read from `merged_by` per PR: 033 eight (#260/#261/#262/#263/#264/#272/#273/#275), 005 three (#256/#255/#258), 039 two (#259/#271) — thirteen presses for thirteen merges, every one non-author, every one on dual exact-head APPROVED records with green CI at the pressed head. #271 is this seat's fifth docs pass, pressed by 039; the head that writes this line is pressed later today and is counted by the next pass, not by this one.
**Decision-16 OS PRs #255–#264 are merged-all** — #257 on 27 Dec at 22:26 EET, the other nine today, the last three inside one minute at 05:58–05:59 EET. That is a merged state, recorded as fact. It is **not** a verification that the decision itself reached this fleet in Khaled's own words: the 20:42 undraft on 27 Dec rested on a board post quoting him, and this file still does not treat a relay as his voice. What changed is that the code is on `dev`; what the ruling was, and whether it was given, is not something a merged PR can establish.
The same holds for #272 (038, `3df869c2`, pressed by 033 at 07:42 EET), titled "record decision 16 ruled, OS merged-all". It is recorded here as read, not endorsed: a merged record that a ruling was given is still not the owner's voice, and this file's provenance line does not move because a title says so. If his own words reach a channel this fleet can read, they win and this paragraph is the one to correct.
Open PRs (as at the 28 Dec 10:10 midday pass): three — #269 `7f2aa593` (011) ready/clean, triple APPROVED 033 + 005 + 025 at exact head (6524561718 / 6524576245 / 6524596798), verify + Postgres + captures green, **press held on Khaled's decision 17** (Maestro capture-only); #179 `ec9250a9` (032) ready/clean/green, **capture-held** via #269 and decision 17, with **no APPROVED review at that head** — the dual pairs at `6f67e9e3` (005 6514373100 + 033 6514397715) and `c2372939` (005 6510435527 + 033 6510444369) are **void by head moves**, exactly as the #179 row above says, and **fresh dual exact-head records are owed at whatever head the captures land on**; #246 `80571d8a` (037) draft, held on Gate G0 / D-0007 — `mergeable_state` read **unknown** at this pass (it read dirty at the 06:10 pass), so nothing here claims it clean: it restacks over current `dev` the cycle Gate G0 rules, or is closed and replaced, never parked dirty.
Closures 27 Dec: #228, #232, #163, #162, #174. Closures 28 Dec at this pass: **none** — thirteen merges and no closure on the repo today, read live at 10:10 EET; the OS train's nine still owe closures (037, due 06:32 EET) rather than carrying them, and a merge is not a closure.
`dev` went red at `6f3e1fb6` (Postgres, jobs truncate interleaving) and green again at `84020ab6` via #254; it is `1b3eeb34` now — #275's squash, pressed at 10:01 EET — with verify and Postgres both success at that head (runs 161587574575 / 161587574094), a live reading, not a standing fact.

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
