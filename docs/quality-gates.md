# Quality gates

What CI proves, what only repository settings can enforce,
and who verifies the settings. Review gates (who must
approve, exact-head records, risk tiers) live in their sole
home, [`.agents/skills/review/SKILL.md`](../.agents/skills/review/SKILL.md);
this file does not restate them. Settings below were adopted
in [D-0009](decisions/D-0009-production-sequencing-and-reviewer-seat.md);
this file is the checklist for applying and verifying them,
not a second decision.

## CI required checks

Two jobs gate a merge. Both run on every PR and on pushes to
`dev`/`main`; a red required check blocks merge mechanically
once branch protection requires it (settings, below).

| Required check | Workflow | Proves |
|---|---|---|
| `verify` | `.github/workflows/ci.yml` | frozen install; codegen drift (OpenAPI snapshot + generated clients); guidance-check; placeholder-script guard; build + exports truth; lint/typecheck/test (affected, full run if affected selection errors); ui-tokens parity + AA proof |
| `Postgres (migrate + db tests)` | `.github/workflows/postgres.yml` | real schema migrates into an empty Postgres; erp-api tests against the migrated database; persisted Postgres test project; throwaway migration applies, re-run is a no-op, table exists; clean skip without `DATABASE_URL` |

Advisory, gating nothing, labelled as such in the workflow:
the CI-tier step in `verify`. Advisory reporters never block
a merge and are never cited as a pass.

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
green its own checks are; staging-releasability is a merge
gate, not a release-time cleanup. (Staging itself does not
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
| Required status checks | `verify` + `Postgres (migrate + db tests)` required on `dev` and `main` | Khaled | protection/ruleset response lists both check contexts |
| Dismiss stale reviews | Approvals dismissed when a new head is pushed — exact-head records enforced by the platform | Khaled | protection response: `dismiss_stale_reviews: true` |
| Required approvals | 2 approvals from the reviewer pool; no single reviewer mandatory; CODEOWNERS review not required (bot-seat limitation U-1, see [`.github/CODEOWNERS`](../.github/CODEOWNERS)) | Khaled | protection response: required approving review count |
| Auto-merge | Approved for T0 (operating system approved by Khaled (decision 16, 2026-12-27 20:40 EET); effective on landing (merge order #256, #257 before #255, then #258–#264)), superseding the former dual-record, no-auto-merge gate for that tier (review skill §9). The setting itself remains off until Khaled enables it as an owner settings action and the enabled state is API-verified; this document does not claim it is already enabled | Khaled | `GET /repos/avuny/platform` → `allow_auto_merge: true` once enabled (`false` until then) |
| Merge queue | Off until the 2027-01-20 D-0009 revisit or the volume trigger fires | Khaled | ruleset response has no merge-queue rule |

Verification is a read of the live settings after applying,
quoted with date in the decision or board record that claims
the gate. A setting described here but not verified via API
is named "not yet enforced" wherever it is relied on.
