# Branch protection and settings-only items

**Status:** approved by Khaled, decision 16, 2026-12-27 20:40 EET
("I approve the OS"); effective on landing (merge order #256, #257
before #255, then #258–#264). The settings below remain owner
actions to apply in Phase 1 — they are not yet applied.
**Scope:** plan §8.2, §15.2 — every enforcement that lives in GitHub
settings or external systems, not in repo files.

**This file is a checklist, never the enforcement.** A rule written
here but not set in the platform does not exist. Conversely, a
setting changed in the platform without updating this checklist is
drift; verification (below) compares the two.

Verified starting point, 27 Dec 2026: `dev` and `main` both
`protected: false`. Gates that exist only as convention do not exist.

Related runbooks: [automation](automation.md),
[failure modes](failure-modes.md).

**D-0009 governs every setting below.** Where the operating-
system plan's target state differs from D-0009 (production
sequencing and reviewer seat, landed), D-0009 stands until
Khaled supersedes it **by name**: 2 approvals from the
reviewer pool, CODEOWNERS-required review deferred to
2027-02-01 (or an org with teams), merge queue deferred to
revisit 2027-01-20, auto-merge off. Plan T0/T1 auto-land /
single-record review takes effect only if Khaled supersedes
D-0009 by name; a met volume trigger does not supersede it.

## Settings checklist — `dev` (integration branch)

- [ ] Require a pull request before merging.
- [ ] Require approvals: **2 from the reviewer pool** (D-0009);
      no single reviewer mandatory. Not 1, and not tiered,
      until Khaled supersedes D-0009 by name (plan T0/T1).
- [ ] Dismiss stale pull request approvals when new commits are
      pushed (exact-head review validity).
- [ ] Do **not** require review from Code Owners:
      CODEOWNERS-required review is off, deferred by D-0009
      to 2027-02-01 or an org with teams (bot seats cannot
      satisfy it, U-1). The CODEOWNERS file is the path-
      ownership record only until then.
- [ ] Require status checks to pass before merging, with the
      required-check selection from item 9 below; require
      branches to be up to date. Merge queue is off,
      deferred by D-0009 to revisit 2027-01-20 (item 2).
- [ ] Require conversation resolution before merging.
- [ ] Block force pushes; block branch deletion.
- [ ] Auto-merge **off** (D-0009 / binding dual-record gate);
      T0/T1 auto-merge only if Khaled supersedes D-0009 by
      name.
- [ ] Do not allow bypassing the above (no admin bypass as routine;
      a bypass is a recorded gate override with reason and expiry).

## Settings checklist — `main` (release branch)

- [ ] Same protections as `dev`, plus: promotion `dev → main` is an
      owner act (reserved decision); no direct pushes by any agent
      identity.
- [ ] Block force pushes and branch deletion; no bypass.

## The 9 settings-only items

These must not be faked in repo files. The repo records the
checklist; the platform holds the truth.

| # | Settings-only item | Plan source | Owner | Verify via |
|---|---|---|---|---|
| 1 | Branch protection on `dev`/`main`: required checks, required approvals, dismiss stale reviews, force-push/deletion blocks | §8.2, §15.2, Phase 1 | Owner applies; coordinator verifies | Branch protection API (below) |
| 2 | Merge queue + auto-merge: **both off** — merge queue deferred by D-0009 to revisit 2027-01-20, auto-merge off; plan T0/T1 enablement only if Khaled supersedes D-0009 by name | §8.3, §10 | Owner applies; coordinator verifies | Rulesets / branch protection API; `allow_auto_merge: false` |
| 3 | CODEOWNERS-required review toggle: **off**, deferred by D-0009 to 2027-02-01 or an org with teams (the CODEOWNERS file is in repo as ownership record; enforcement is a setting) | §6.4, §10 | Owner | Branch protection API: `require_code_owner_reviews: false` until the deferral is superseded |
| 4 | GitHub App creation/installation/permissions per agent, incl. coordinator; PAT path removal | §3.4, §12.7, §15.2 | Owner (reserved: secrets/external permissions) | App installations API; each agent acts under its own bot identity |
| 5 | Environments + protection rules for staging/production | §8.4, Phase 5 | Owner | Environments API; staging does not exist yet (U-5) |
| 6 | Labels as state vocabulary (assignees + project-board state machine rejected by D-0009, revisit 2027-01-09; bots cannot be assignees) | §7.1, §10 | Coordinator proposes set; owner approves | Labels API; declarative home undecided (U-13) |
| 7 | Secrets for digest/metrics/stale bots (App private keys/tokens in Actions secrets or vault) | §10 | Owner | Secrets exist by name only; values never in repo, logs, or chat |
| 8 | Owner successor vault access | §4.5 | Owner | Vault record; successor unnamed (U-7) — at most a name + pointer in repo, never credentials |
| 9 | Required-check selection: which CI jobs gate vs advise | §8.2 | Coordinator proposes; owner approves | Branch protection API: required status check contexts |

For item 9, the jobs exist in repo (`.github/workflows/ci.yml` job
`verify`, `.github/workflows/postgres.yml` job `postgres`); which of
them gate is the setting. Advisory reporters (e.g. the CI-tier step)
gate nothing and are labelled advisory. A red required check blocks
merge mechanically; no role waives it except a recorded owner gate
override.

## API verification

Run after any settings change and at each phase gate. Read-only;
uses the caller's own authenticated `gh` session — no token is
written into the repo or this file.

```sh
# Branch protection truth for both branches (404 = unprotected)
gh api repos/avuny/platform/branches/dev/protection
gh api repos/avuny/platform/branches/main/protection

# Required checks, approvals, stale-dismissal, code-owner review,
# force-push/deletion blocks are fields of the two responses above:
#   required_status_checks.contexts
#   required_pull_request_reviews.required_approving_review_count
#   required_pull_request_reviews.dismiss_stale_reviews
#   required_pull_request_reviews.require_code_owner_reviews
#   allow_force_pushes.enabled / allow_deletions.enabled

# Rulesets (merge queue and ruleset-based protection live here)
gh api repos/avuny/platform/rulesets

# Environments and their protection rules
gh api repos/avuny/platform/environments

# Labels (state machine vocabulary)
gh api repos/avuny/platform/labels --paginate --jq '.[].name'

# App installations visible to the caller (identity per agent)
gh api user/installations --jq '.installations[].app_slug'
```

Verification passes only when the API response matches every checked
box above. "Set in the UI" without an API read-back is not verified.
Record the verification date and the exact head it was run against
in the phase-gate evidence; settings drift found later is a P1
blocker (outcome critical path) if a gate is missing, P2 otherwise.
