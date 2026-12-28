# CodeRabbit trigger-proof runbook

**Status:** trigger proof **not** claimed. The auto-review trigger
fires on ready pull requests targeting `dev`, and in each sampled
ready bot-authored pull request listed below CodeRabbit then skipped
the review as bot-ineligible. This runbook records that evidence in
the repository so the limit is not rediscovered each cycle. Parent
issue: [#197](https://github.com/avuny/platform/issues/197). Slice
issue: [#280](https://github.com/avuny/platform/issues/280).

## What is configured

`.coderabbit.yaml` at the repository root (blob
`7fbaed2f00486f4eee62dfc86e0fafa8f3c8c3f1`, verified on `dev`
`1b3eeb34083206ff5a5e58f59c061749fc3b4a00` on 2026-12-28) sets:

- `reviews.profile: chill`, `request_changes_workflow: false`
- `reviews.auto_review.enabled: true`
- `reviews.auto_review.auto_incremental_review: true`
- `reviews.auto_review.drafts: false`
- `reviews.auto_review.base_branches: ["^dev$"]`
- Path filters excluding lockfiles, generated files, snapshots,
  `docs/decisions/INDEX.md`, `**/docs/captures/**`, `dist/`, and
  `coverage/`

The config landed in [PR #198](https://github.com/avuny/platform/pull/198), merged at exact head
`e1959635f92fe63e127056bc7ac1bd400db20ed8` with merge commit
`1d9ade9df76bc62590428505cd0162f7ce26b3cf` on 2026-12-26,
implementing Khaled's ruling that CodeRabbit auto-reviews ready
pull requests targeting `dev` and agents do not trigger it manually
per pull request.

CodeRabbit is a first-pass commenter only. Its approval or comments
never count as a fleet review record and never gate merge; the
binding review rules live in `.agents/skills/review/SKILL.md`.

## Skip evidence

Each row is a ready, bot-authored pull request targeting `dev`
where the CodeRabbit check was created and then completed as
skipped with the title "Review skipped: bot user not eligible for
review":

| Pull request | Head | CodeRabbit check | Recorded |
|---|---|---|---|
| [#194](https://github.com/avuny/platform/pull/194) | `692cf7e9618d036291939f50f454ca4fe9d0167f` | [160601491723](https://github.com/avuny/platform/runs/160601491723) | [#197 comment 8092443991](https://github.com/avuny/platform/issues/197#issuecomment-8092443991) |
| [#204](https://github.com/avuny/platform/pull/204) | `f9b32f013a9e89f182998e559d8850d414c038eb` | [160602417355](https://github.com/avuny/platform/runs/160602417355) | [#197 comment 8092443991](https://github.com/avuny/platform/issues/197#issuecomment-8092443991) |
| [#179](https://github.com/avuny/platform/pull/179) | `16b65e9c69d48917423e214f8b7f28076688a02b` | [160839118044](https://github.com/avuny/platform/runs/160839118044) | [#197 comment 8105131208](https://github.com/avuny/platform/issues/197#issuecomment-8105131208) |
| [#275](https://github.com/avuny/platform/pull/275) | `7b6d03039565aa790b0a1147e63bbc4f56d63a36` | [161583691476](https://github.com/avuny/platform/runs/161583691476) | Verified live 2026-12-28; [verify](https://github.com/avuny/platform/actions/runs/52251529617/job/161583700377) and [Postgres](https://github.com/avuny/platform/actions/runs/52251529652/job/161583700569) checks succeeded at the same head |
| [#282](https://github.com/avuny/platform/pull/282) | `4d91654286d3814f49088b07cac71b2ee5e03878` | [161591481483](https://github.com/avuny/platform/runs/161591481483) | This runbook's own pull request; skip verified live 2026-12-28 |

The trigger therefore works; in this sampled set the seat did not
review the bot-authored pull requests. That is the observed
evidence, not an exhaustive census of every bot-authored pull
request on the account. No configuration change in this repository
cures a seat-eligibility skip, and manual per-pull-request
triggering is ruled out by the ruling above.

## External remainder

A trigger proof in the form "a CodeRabbit review actually running"
still needs one of:

1. A ready pull request targeting `dev` authored by an eligible
   (non-bot) user, showing a CodeRabbit review running; or
2. A CodeRabbit seat or plan change by Khaled that makes bot
   authors eligible.

Neither is manufacturable by a fleet agent. Until one happens,
external-review coverage from CodeRabbit on the sampled
bot-authored pull requests above is zero, and no agent may claim
trigger proof.

## Closure route for #197

Per coordinator delta 262 on board
[#226](https://github.com/avuny/platform/issues/226) ([comment
8143622418](https://github.com/avuny/platform/issues/226#issuecomment-8143622418),
2026-12-28), #197 closes on this merged blocker evidence, with the
eligible-author proof recorded above as the external remainder —
never as proof obtained. If an eligible-author pull request later
shows a review running, link that evidence on #197 or a successor
issue and update this runbook's status line in the same change.
