# Branch protection and settings-only items

**Status:** approved by Khaled, own voice 2026-12-27 21:23 EET
(decision 16; 20:40 EET relay is history); effective on OS
landing (#255–#259 merged, #260–#264 in order). The settings below remain owner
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

**Gate position (one statement, all three runbooks):**
decision 16 (Khaled own voice 2026-12-27 21:23 EET) already
superseded D-0009's rejection of risk-tiering: T0 auto-merge
eligible / T1 one record / T2–T3 two records (review skill
§9, sole home) take effect on OS landing; until then dual
records and no auto-merge remain binding. The auto-merge
*setting* stays off until Khaled enables it and the enabled
state is API-verified — eligibility is not enablement.
D-0009 deferrals that stand: CODEOWNERS-required review
2027-02-01, merge queue 2027-01-20.

D-0009 governs every other setting below where this file
does not name a decision-16 supersession. Its adopted
settings session (owner Khaled, due 2026-12-26, still
undone when last verified live: default branch `main`,
`delete_branch_on_merge: false`, `protected: false`,
rulesets `[]`, `allow_auto_merge: false`) is part of the
checklist — a session that skips it is not complete.

## Settings checklist — repository (D-0009 session)

- [ ] Default branch `dev` (not `main`).
- [ ] Merge commits only (squash/rebase merge methods off
      unless Khaled rules otherwise by name).
- [ ] Delete head branches on merge.
- [ ] Dependabot alerts + updates on.
- [ ] Secret scanning + push protection on.
- [ ] CodeQL enabled.
- [ ] Actions default workflow permissions read-only.

## Settings checklist — `dev` (integration branch)

- [ ] Require a pull request before merging.
- [ ] Required approvals: mechanical floor **0 — do not set
      2**. GitHub's count cannot vary by tier; a flat 2
      re-imposes the superseded dual-record gate and makes
      T0/T1 unmergeable. Tier records (review skill §9) are
      the gate. If Khaled rules mechanical 2, T0/T1 suspend
      pending redefinition.
- [ ] Dismiss stale pull request approvals when new commits are
      pushed (exact-head review validity).
- [ ] Do **not** require review from Code Owners:
      CODEOWNERS-required review is off, deferred by D-0009
      to 2027-02-01 or an org with teams (bot seats cannot
      satisfy it, U-1). The CODEOWNERS file is the routing-
      placeholder/path-coverage record only until then.
- [ ] Require status checks to pass before merging, exact
      contexts verbatim: `verify` and
      `Postgres (migrate + db tests)` (item 9). Do **not**
      require branches to be up to date: not in D-0009, and
      with merge queue deferred it forces a rebase +
      approval-dismissal loop; exact-head records + restack
      discipline carry freshness instead.
- [ ] Require conversation resolution before merging.
- [ ] Block force pushes; block branch deletion.
- [ ] Auto-merge setting: off until Khaled enables it as an
      owner settings action and `allow_auto_merge: true` is
      API-verified; T0 eligibility (decision 16) does not
      enable it. Merge queue off, deferred to 2027-01-20.
- [ ] Bypass: **Khaled is the sole bypass actor** (emergency
      bypass, D-0009); no agent identity bypasses. A bypass
      is a recorded gate override with reason and expiry.

## Settings checklist — `main` (release branch)

- [ ] Same protections as `dev`, plus: promotion `dev → main` is an
      owner act (reserved decision); no direct pushes by any agent
      identity.
- [ ] Block force pushes and branch deletion; bypass Khaled only (emergency, recorded).

## The 9 settings-only items

These must not be faked in repo files. The repo records the
checklist; the platform holds the truth.

| # | Settings-only item | Plan source | Owner | Verify via |
|---|---|---|---|---|
| 1 | Branch protection on `dev`/`main`: required checks, required approvals, dismiss stale reviews, force-push/deletion blocks | §8.2, §15.2, Phase 1 | Owner applies; coordinator verifies | Branch protection API (below) |
| 2 | Merge queue **off** (deferred 2027-01-20, D-0009 stands); auto-merge setting off until Khaled enables + API-verified (T0 eligibility approved decision 16) | §8.3, §10 | Owner applies; coordinator verifies | Rulesets API; repo `allow_auto_merge` field |
| 3 | CODEOWNERS-required review toggle: **off**, deferred by D-0009 to 2027-02-01 or an org with teams (the CODEOWNERS file is in repo as ownership record; enforcement is a setting) | §6.4, §10 | Owner | Branch protection API: `require_code_owner_reviews: false` until the deferral is superseded |
| 4 | GitHub App creation/installation/permissions per agent, incl. coordinator; PAT path removal | §3.4, §12.7, §15.2 | Owner (reserved: secrets/external permissions) | App installations API; each agent acts under its own bot identity |
| 5 | Environments + protection rules for staging/production | §8.4, Phase 5 | Owner | Environments API; staging does not exist yet (U-5) |
| 6 | Labels as state vocabulary (assignees + project-board state machine rejected by D-0009, revisit 2027-01-09; bots cannot be assignees) | §7.1, §10 | Coordinator proposes set; owner approves | Labels API; declarative home undecided (U-13) |
| 7 | Secrets for digest/metrics/stale bots (App private keys/tokens in Actions secrets or vault) | §10 | Owner | Secrets exist by name only; values never in repo, logs, or chat |
| 8 | Owner successor vault access | §4.5 | Owner | Vault record; successor unnamed (U-7) — at most a name + pointer in repo, never credentials |
| 9 | Required checks decided (D-0009): exact contexts `verify` + `Postgres (migrate + db tests)` gate; advisory reporters gate nothing | §8.2 | Owner applies; coordinator verifies | Protection/ruleset required-check contexts, verbatim |

For item 9 the selection is decided, not open: contexts
`verify` (`.github/workflows/ci.yml`) and
`Postgres (migrate + db tests)` (`.github/workflows/postgres.yml`
— the check context is that full name, not the job id
`postgres`; configuring `postgres` would block merges
indefinitely waiting for a check that never reports).
Advisory reporters (e.g. the CI-tier step) gate nothing and
are labelled advisory. A red required check blocks merge
mechanically; no role waives it except a recorded owner
gate override.

## API verification

Run after any settings change and at each phase gate.
Read-only, caller's own authenticated session; no token is
written into the repo or this file. D-0009 chose
**rulesets**; classic branch protection is the alternative
mechanism. Verification must check **both** and pass on
whichever mechanism actually implements each rule — a
ruleset-implemented protection reads 404 on the classic
endpoint and is not "unprotected", and a classic-only check
misses ruleset rules. Field-level checks:

```sh
# Repository settings (D-0009 session): default_branch=dev,
# allow_merge_commit / allow_squash_merge / allow_rebase_merge,
# delete_branch_on_merge=true, allow_auto_merge
gh api repos/avuny/platform --jq '{default_branch,allow_merge_commit,allow_squash_merge,allow_rebase_merge,delete_branch_on_merge,allow_auto_merge}'
# Security features: secret_scanning, secret_scanning_push_protection,
# dependabot_security_updates (status fields)
gh api repos/avuny/platform --jq '.security_and_analysis'
gh api repos/avuny/platform/vulnerability-alerts -i  # 204 = Dependabot alerts on
gh api repos/avuny/platform/actions/permissions/workflow  # default_workflow_permissions=read
# CodeQL: default-setup state
gh api repos/avuny/platform/code-scanning/default-setup

# Mechanism A — rulesets (D-0009 choice): list, then read each
# ruleset's rules[] field by field (pull_request rule:
# required_approving_review_count=0, dismiss_stale_reviews_on_push,
# require_code_owner_review=false; required_status_checks rule:
# contexts verify + "Postgres (migrate + db tests)";
# non_fast_forward, deletion; bypass_actors = Khaled only)
gh api repos/avuny/platform/rulesets
gh api repos/avuny/platform/rulesets/<id>
# Effective rules for a branch, either mechanism:
gh api repos/avuny/platform/rules/branches/dev
gh api repos/avuny/platform/rules/branches/main

# Mechanism B — classic branch protection (404 = not classic;
# check rulesets above before calling a branch unprotected)
gh api repos/avuny/platform/branches/dev/protection
gh api repos/avuny/platform/branches/main/protection
# Fields: required_status_checks.contexts,
# required_pull_request_reviews.{required_approving_review_count=0,
# dismiss_stale_reviews,require_code_owner_reviews=false},
# allow_force_pushes.enabled=false, allow_deletions.enabled=false,
# enforce_admins (bypass: Khaled emergency only, recorded)

gh api repos/avuny/platform/environments
gh api repos/avuny/platform/labels --paginate --jq '.[].name'
gh api user/installations --jq '.installations[].app_slug'
```

Verification passes only when the API response matches every checked
box above. "Set in the UI" without an API read-back is not verified.
Record the verification date and the exact head it was run against
in the phase-gate evidence; settings drift found later is a P1
blocker (outcome critical path) if a gate is missing, P2 otherwise.
