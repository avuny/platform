# Quality gates

What CI proves, what only repository settings can enforce,
and who verifies the settings. Review gates (who must
approve, exact-head records, risk tiers) live in their sole
home, [`.agents/skills/review/SKILL.md`](../.agents/skills/review/SKILL.md);
this file does not restate them. Settings below were adopted
in [D-0009](decisions/D-0009-production-sequencing-and-reviewer-seat.md);
this file is the checklist for applying and verifying them,
not a second decision.

## CI checks

Two required checks are approved in
[D-0009](decisions/D-0009-production-sequencing-and-reviewer-seat.md)
and
[D-0011](decisions/D-0011-agentic-operating-system.md):
`verify` and `Postgres (migrate + db tests)`. A third job,
`ci-wiring`, runs as an additional CI job; it is not a required
status context, and becomes one only through an explicit owner
amendment to that approved target. All three jobs run on every
PR and on pushes to `dev`/`main`; a red required check blocks
merge mechanically once branch protection requires it
(settings, below). A skipped required job reports success, so
the wiring assertions that prove `verify` is enabled also run
outside it: in the independent `ci-wiring` job, and again as a
step of the Postgres job in its own workflow file, so disabling
both `ci.yml` jobs together is still caught. Disabling all
three, or the workflows in repository settings, is the settings
layer below — no in-repo check can prove its own execution.
The three jobs are therefore **not self-protecting** against a
PR that disables all three executors
together: no copy of the wiring assertions would run, and a
skipped required job reports success. The actual protection
against that mutation is process, not these checks: every
workflow path is T3 (owner approval plus two independent
exact-head records; sole home
[`.agents/skills/review/SKILL.md`](../.agents/skills/review/SKILL.md)
§9), so a workflow-disabling PR cannot merge on CI evidence
alone, and the settings below are the mechanical layer once
applied and API-verified. Until then this limit is named, not
assumed away.

| Check | Required status context | Workflow | Proves |
|---|---|---|---|
| `verify` | yes — approved in D-0009/D-0011 | `.github/workflows/ci.yml` | frozen install; codegen drift (OpenAPI snapshot + generated clients); guidance-check; placeholder-script guard; db-tools dist/bin proof; build + exports truth; lint/typecheck/test (affected, full run if affected selection errors); ui-tokens parity + AA proof |
| `ci-wiring` | no — additional CI job until an explicit owner amendment adds it | `.github/workflows/ci.yml` | CI wiring assertions run independently of `verify`: guard steps present, enabled and hard-failing; `verify` job itself not disabled or softened; `pull_request` trigger unfiltered (no branch/path/type filter that could exclude PRs targeting `dev`) |
| `Postgres (migrate + db tests)` | yes — approved in D-0009/D-0011 | `.github/workflows/postgres.yml` | real schema migrates into an empty Postgres; erp-api tests against the migrated database; auth race suite; jobs queue/outbox integration suites; persisted Postgres test project; throwaway migration applies, re-run is a no-op, table exists; clean skip without `DATABASE_URL` |

Advisory in intent, labelled as such in the workflow: the
CI-tier step in `verify`. Named failure mode: the step has
no `continue-on-error`, so if the reporter script throws,
`verify` fails and merge is blocked mechanically — advisory
intent, gating failure mode. Cure (owner: #84 testing lane,
workflow PR): add `continue-on-error: true` to that step.
Until then it is never cited as a pass, and a red `verify`
caused only by the reporter is named as such, not waived
silently.

## Merge queue

Not enabled. D-0009 deferred merge queue and preview
deploys, revisit 2027-01-20 from staging/CI evidence. The
trigger to adopt is PR volume above 5/day (>5/day, plan
§10/§15.3 — already met at ~21 merges/day, 21–27 Dec, but a
met trigger does not override the D-0009 deferral), when serialising
integration (lockfile and generated-file conflicts) through a
queue that validates against the current integration head
beats manual sequencing. Adopting it is a settings change
(below) plus a decision record superseding the D-0009
deferral — not a code change in this repo.

## Integration branch — always staging-releasable (§8.3)

`dev` is the integration branch and must always be
staging-releasable: every merge to `dev` leaves it in a state
that could be deployed to staging as-is — required checks
green on the merged head, migrations applicable, no
half-landed slice that needs a follow-up merge to become
coherent. A change that would leave `dev` not
staging-releasable does not merge until it is whole, however
green its own checks are; whether that state blocks a merge is the
review skill's gate (sole home, §9) — this section defines
the branch state only, it is not a second gate. (Staging itself does not
exist yet, U-5; this rule binds the branch state now so the
environment, when it lands, deploys `dev` without a
stabilisation phase.)

## Settings-only flags (owner applies, API verifies)

None of these can be landed from a branch. Each is a
repository setting; the owner (Khaled) applies it, and the
applied state is verified through the API, never assumed
from this document. Until verified, the gate does not exist.

| Setting | Target state | Owner | Verify via API |
|---|---|---|---|
| Branch protection / rulesets on `dev`, then `main` | PR required; no direct or force push; emergency bypass for Khaled only | Khaled | `GET /repos/avuny/platform/rulesets`, `GET /repos/avuny/platform/branches/dev/protection` (same for `main`) |
| Required status checks | `verify` + `Postgres (migrate + db tests)` required on `dev` and `main` (the two contexts approved in D-0009/D-0011; `ci-wiring` is an additional CI job, not a required context, until an explicit owner amendment adds it) | Khaled | protection/ruleset response lists both approved check contexts |
| Dismiss stale reviews | Approvals dismissed when a new head is pushed — exact-head records enforced by the platform | Khaled | protection response: `dismiss_stale_reviews: true` |
| Required approvals | **Mechanical floor 0 — do not set 2.** GitHub's approval count cannot vary by risk tier, so a flat 2 would silently re-impose the superseded dual-record gate and make T0 (0 records) and T1 (1 record) unmergeable. The tier records in the review skill §9 are the gate, enforced by coordinator/reviewer press discipline plus dismiss-stale-reviews below; CODEOWNERS review not required (bot-seat limitation U-1, see [`.github/CODEOWNERS`](../.github/CODEOWNERS)). If Khaled instead rules a mechanical 2, T0/T1 are suspended until that ruling redefines them — the two cannot be applied together | Khaled | protection response: required approving review count = 0 |
| Auto-merge | Approved for T0 (operating system approved by Khaled, own voice 2026-12-27 21:23 EET (decision 16; 20:40 EET relay is history); effective on landing (OS train #255–#264 in order)), superseding the former dual-record, no-auto-merge gate for that tier (review skill §9). The setting itself remains off until Khaled enables it as an owner settings action and the enabled state is API-verified; this document does not claim it is already enabled | Khaled | `GET /repos/avuny/platform` → `allow_auto_merge: true` once enabled (`false` until then) |
| Merge queue | Off until the 2027-01-20 D-0009 revisit or the volume trigger fires | Khaled | ruleset response has no merge-queue rule |

Verification is a read of the live settings after applying,
quoted with date in the decision or board record that claims
the gate. A setting described here but not verified via API
is named "not yet enforced" wherever it is relied on.
