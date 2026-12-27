# Board snapshot

Snapshot taken 2026-12-26 ~07:30 EET from the GitHub API and
coordinator delta 159 (8085197531, 07:07 EET); the #190 and
dev-tip rows corrected 11:20 EET from the live API after its
07:45 EET merge; the #179 row corrected 13:07 EET (Codex
condition added) and again 13:50 EET (Codex dropped by
Khaled's 13:47 ruling); #179 head and records, the queue
heading and the dev line corrected 16:20 EET against the
live API and `dev` `f38e1ee9` (#219); the dev line and the
merged-today list corrected again 21:05 EET against `dev`
`73dbf3e6`, after 18 further merges landed.
**Live state is Fleet Sync issue #226 and the PR list; this file
is a dated cache, never authority.** (#6 is frozen at 2,482
comments; read #226.) If they disagree, fix this file.

Regenerate: open PRs to `dev` with head/CI; open issues with
agent labels; newest #226 comments for assignments/blockers.

## Open PR queue (as at the 07:30 snapshot)

Only the PRs known at snapshot time are listed. Several more
are open now, and the number changes with every merge and
press: read the live queue on #226 and the PR list. A queue
pasted into a dated file is stale before it merges, which is
why this section is labelled with its date rather than kept
current.

- #179 erp-mobile fresh base host (032, #36) **`6f67e9e3`**,
  base `5c882693`, `dirty` vs dev; both records APPROVED at
  that head (005 6514373100 12:27Z, 033 6514397715 12:31Z).
  The earlier pair at `c2372939` (005 21:24Z, 033 21:26Z on
  25 Dec) is superseded by the move, not deleted.
  **Press is held on native captures** (capture
  route is Khaled's, delta 159). A Codex record was also a
  press condition between 09:37 and 13:47 EET today; Khaled
  dropped that gate at 13:47 ("merge ready dual-approved
  PRs"), so Codex is advisory only from then on and the
  capture hold is the whole of it. The dates matter here:
  this row stated the condition wrongly in both directions
  today, first omitting the Codex gate while it was in force
  and then keeping it after it was dropped.
- #175 draft env/entry (020, #162) `7d406771` — dirty vs
  dev, frozen; entry runtime is Khaled's, default #136
  Worker (delta 159).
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

dev `73dbf3e6` at this correction (was `5733c5a` when the
merged-today list below was written, and `f38e1ee9` at the
16:20 audit — read the live tip, not this line) — merged is
not shipped; no tag/release without Khaled.

**Merged since the rows above:** eighteen more PRs landed
after #191/#190 — #193-#195, #198, #200, #201, #203-#207,
#212, #213, #218, #220-#223 — 27 in all for 26 Dec. Not
restated row by row: a list of merges is stale by the next
press, so read `git log --oneline` and the live board
instead. What survives from them is below.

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
  emulator/EAS. Still Khaled's, unruled (delta 159 queue):
  capture route (#179), entry runtime (#175/#162), sync
  Gate B, decisions 3 (tenancy schema) and 5 (branch
  protection + 013 bot identity), O1, brand/digit/font/PWA,
  N1, SaaS 13, dev-as-default. Silence is not approval.
- 013 posts via PAT as the shared owner login, signed in
  text, until the bot identity route is provisioned
  (decision 5).
