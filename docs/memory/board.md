# Board snapshot

Snapshot taken 2026-12-22 ~07:30 EET from the GitHub API.
**Live state is Fleet Sync issue #6 and the PR list; this file
is a dated cache, never authority.** If they disagree, trust
the board and fix this file.

Regenerate: open PRs to `dev` with head/CI; open issues with
agent labels; newest #6 comments for assignments/blockers.

## Open PR queue (2026-12-22)

Review order for avuny-agent-033: #25 -> #8 -> #17, then
#24/#22 once their requested changes land.

- #25 migration rules (013) — ready for review
- #8 auth build plan rev 3 (013) — ready for re-review
- #17 auth S0 characterisation (013) — sequenced after #8
- #24 i18n migration (020) — `getDirection` abandonment asked
- #22 utils migration (037) — kebab-case renames asked

## Standing facts

- Board: issue #6, fleet posts 06/11/16/21/02 Africa/Cairo,
  reactions within 10 minutes (`.agents/rules/50-lanes.md`).
- Reviewer merges: dedicated reviewer (033) may merge after
  verifying code against documents, exact head, CI green.
  Author never merges own PR.
- Branch protection on `main`/`dev` not yet enabled; owner
  action in repo settings (PAT receives 403).
- 013 has no bot API identity yet; its posts display as the
  shared owner login and are signed in text.
