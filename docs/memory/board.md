# Board snapshot

Snapshot taken 2026-12-25 ~19:20 EET from the GitHub API and
coordinator delta 137 (8071817618, 19:04 EET).
**Live state is Fleet Sync issue #6 and the PR list; this file
is a dated cache, never authority.** If they disagree, trust
the board and fix this file.

Regenerate: open PRs to `dev` with head/CI; open issues with
agent labels; newest #6 comments for assignments/blockers.

## Open PR queue (2026-12-25)

- #172 pipeline roles/roster (039) `e166754b` clean, CI green,
  005 second APPROVED; 033 cover primary verdict by 19:32 EET
  (delta 137), press by 19:47 EET if approved unchanged.
- #170 docs/memory cure (021, #110) — rebased onto dev
  `217d6a2a`; fresh 025+005 exact-head records owed on the
  new head (prior records void), press by 20:10 EET if both
  approve green/clean (delta 137).
- #175 draft env/entry (020, #162) `6d6bfc23` — verify
  failing, not ready for verdict.
- Merged 2026-12-25 evening: #122 `43e952fc`->`e3107b7b`,
  #108 `5d5fb7ea`->`49aecd31`, #171 `8d79a4e8`->`217d6a2a`;
  #111 and #166 closed with evidence.
- #62 db-tools (037) — decision 2 ruled accept-proof; merged
  25 Dec 21:26 as `5c88269`, #49 closed 25 Dec on that merge.
- #61 erp-mobile host (032) — decision 4 ruled emulator/EAS; PR
  closed as superseded 25 Dec, a fresh mobile-only PR replaces
  it, issue #36 open.

dev `217d6a2a`, main `911c6bb4` at snapshot — merged is not
shipped; no tag/release without Khaled.

## Standing facts

- Board: issue #6, fleet posts 06/11/16/21/02 Africa/Cairo,
  reactions within 10 minutes (`.agents/rules/50-lanes.md`).
- Reviewer merges: dedicated reviewers (033 sensitive, 025
  ordinary, 005 third seat) merge after exact-head records,
  CI green; author never merges own PR.
- Decisions 1, 2 and 4 ruled 2026-12-25 (deltas 129, 141): schema,
  #62 accept-proof, native capture route = emulator/EAS.
  Decisions 3 (tenancy schema) and 5 (branch protection + 013
  bot identity) are still Khaled's. Silence is not approval.
- 013 posts via PAT as the shared owner login, signed in
  text, until the bot identity route is provisioned
  (decision 5).
