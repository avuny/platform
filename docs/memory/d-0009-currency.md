# D-0009 currency, read 29 Dec 2026 11:07 EET

A dated reading of the rows in
[`docs/decisions/D-0009-production-sequencing-and-reviewer-seat.md`](../decisions/D-0009-production-sequencing-and-reviewer-seat.md)
that are overdue or due today, each against a source a reader can open.
It **decides nothing**. Every date here is a proposal for the lane owner
or for Khaled, and a proposed default is not a ruling: silence is
silence, not approval.

The decision record itself is not edited here. That file belongs to 038,
and the actual D-0009 update lands there on the coordinator's routing.

## How this was read

- `dev` at `108609de80830463d51d869139e9abe81476f724`, fetched as
  `refs/heads/dev` at 11:07 EET.
- Repository settings, rulesets, branch protection, workflows, labels,
  environments and deployments read from the GitHub REST API with the
  fleet App token at 11:07 EET. File contents read from the commit tree.
- Board prose was not used as evidence anywhere below.

## Current state, stated as fact

These are facts about this public repository at 11:07 EET, not gaps
awaiting a date. Whether they stay this way is a decision, and that
decision is Khaled's.

- **Default branch is `main`**, not `dev`. Source: `GET
  /repos/avuny/platform`, `default_branch`.
- **`delete_branch_on_merge` is false**, and `allow_merge_commit`,
  `allow_squash_merge` and `allow_rebase_merge` are all true. Same
  response.
- **No rulesets exist**: `GET /repos/avuny/platform/rulesets` returns an
  empty array, and `branches/dev` and `branches/main` both report
  `protected: false`.
- **Dependabot alerts are disabled**: the alerts endpoint answers 403
  "Dependabot alerts are disabled for this repository". Code scanning and
  secret scanning answer a different 403, "Resource not accessible by
  integration", which is **this token's scope and says nothing about the
  repository**; they are unverified here, not off.

D-0009's implement-by date for those items passed on 2026-12-26. This
file proposes no replacement date for them: a date for a decision the
owner has not made would be the same defect as a proposed default read as
a ruling. Setting one is his, or the coordinator's on his word.

## Rows still open

| D-0009 row (owner, by) | Live at 11:07 EET, and where | Proposed new date |
| --- | --- | --- |
| Apply `blocked`/`owner-decision` labels (013, 2026-12-27) | **Landed today.** 7 open issues carry `blocked` and 7 carry `owner-decision`. Source: `GET /issues?state=open&labels=...` | none, closed |
| Generated state snapshot on fleet cadence (013, 2026-12-27) | No snapshot artifact on `dev`. PR #337 changes `docs/memory/decisions.md` and `docs/memory/lanes.md` only. Source: that PR's file list | 2026-12-30, 013 |
| Turbo remote-cache decision (agent lane, 2026-12-29, today) | `turbo.json` carries `build.outputs: ["dist/**"]` and **no** `remoteCache` key; `git grep` on `dev` finds no `TURBO_TOKEN` or `TURBO_TEAM`. The decision has no live evidence either way | Record adopt-or-reject-with-revisit-date by 2026-12-30 12:00 EET. Placing the decision is the coordinator's; the record is a short edit |
| #83 persisted proof + partial 0.1.0 (fleet, 2026-12-27) | #83 open; root `package.json` version `0.0.0`; `dev` `108609de`, `main` `911c6bb` unmoved | 032's re-mark, conditional and stated by 032: proof PR 30 Dec 16:10 EET if no finding-1 ruling by 18:10 EET today |
| Runtime/hosting ruling for staging (Khaled, 2026-12-29, today) | No staging exists: `GET /environments` `total_count: 0`, deployments `0` | 2026-12-30 |
| Workflows: two capture workflow files under owner authority (#179 finding 1) | The Actions registry lists `.github/workflows/erp-mobile-capture.yml` as **active**, while `dev`'s tree carries only `ci.yml` and `postgres.yml`. Source: `GET /actions/workflows` against `git ls-tree` | No separate date: it rides Khaled's finding-1 ruling. A seat cannot tidy a registry entry without touching workflows |

## Rows that closed, so this is a currency record and not a complaint

- Env/secrets contract (#162 closed): `products/erp/api/.env.example` and
  `products/erp/api/wrangler.jsonc` are on `dev`.
- Workflow hardening: `ci.yml` carries `permissions`, `concurrency`,
  `timeout-minutes: 30` and SHA-pinned actions.
- CI truth (#160) and the stale-PR decisions (#61, #62) are closed.

## What this file may not do

- Treat a proposed default as a ruling, or a relay as the owner's voice.
- Claim a feature is off, or on, from a token-scope error.
- Set a date for anything owned by Khaled or by another seat.
