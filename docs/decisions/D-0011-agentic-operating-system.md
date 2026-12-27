# D-0011 — Agentic operating system

Date: 2026-12-27. Status: PROPOSED, pending Khaled. Nothing
in this record is binding until Khaled rules on it; silence
is not approval. Source: coordinator-rule plan (agentic
repository operating system, normative target-state design
for owner approval), census of avuny/platform 21–27 Dec 2026.

## Context

The plan's census: 126 merged PRs in 7 days with 1
user-facing feature; 2,887 board comments (63% of repo
comments); mean 4.3 review records per PR; `main` still the
initial commit, `dev` 337+ ahead, 0 deployments; `dev` and
`main` both unprotected when verified live 27 Dec. Design
constraints drawn from it: intake must be outcome-gated,
narration does not scale, review depth must be risk-tiered,
done must terminate at staging, and convention-only gates do
not exist.

Evidence corrected against `dev` at 84020ab, superseding the
plan's §1.1/Appendix C counts: the rule system on `dev` is
8 files, 297 lines under `.agents/rules/` (not 9 files, 472
lines), and landed decisions are D-0001…D-0009 (not
D-0001…D-0010). D-0010 is reserved by PR #246 (seed-vs-admin
configuration rule) and is not on `dev`; this record is
therefore D-0011. Census figures above are the plan's, not
re-verified here.

## Decision summary

Adopt the operating system as target state: one global
outcome, pull assignment with WIP limits and parking,
structured state over comments, event-driven exceptions with
one daily digest, risk-tiered review, staging definition of
done with labelled evidence levels, a decision register, and
the anti-over-engineering test for every mechanism. Each
mechanism has exactly one home; homes link, never copy.

| Mechanism | Home |
|---|---|
| Coordinator and owner charters, authority, reserved decisions | `.agents/rules/` charter rules (sibling PR) |
| Lanes, WIP limits, parking, cadence repeal | `.agents/rules/50-lanes.md` (sibling PR) |
| Roles and seats | `.agents/roles/` (sibling PR) |
| Review tiers T0–T3, exact-head and author rules | [`.agents/skills/review/SKILL.md`](../../.agents/skills/review/SKILL.md) §9 — sole binding home for review |
| Outcome intake (capability, staging acceptance, date, kill/descope, budget) | `.github/ISSUE_TEMPLATE/outcome.md` (sibling PR) |
| Lane intake (criterion, locks, context bundle, expiry, duplicate check) | `.github/ISSUE_TEMPLATE/lane.md` (sibling PR) |
| PR purpose line, tier, exact head, evidence level, deletion named | `.github/pull_request_template.md` (sibling PR) |
| Path ownership and its defect rule | [`.github/CODEOWNERS`](../../.github/CODEOWNERS) |
| Required CI checks, merge queue, settings checklist | `docs/quality-gates.md` (sibling PR) |
| Decision register format, defaults, relay, expiry, supersedes | [`README.md`](README.md) in this directory |
| This adoption record | this file |

Sibling-PR homes land in their own PRs from the same base;
until they merge, the path names above are the agreed homes,
not yet files on `dev`.

## Conflicts and repeals

Approval of this record must rule on each conflict; none is
resolved by this record alone.

- **Dual record / no auto-merge vs T0–T1.** Binding today:
  dual fleet exact-head records on every PR, no auto-merge,
  and D-0009 rejected risk-tiering docs to one review
  (revisit 2027-01-02). The T0 auto-merge / T1 single-record
  table in the review skill is DRAFT until Khaled supersedes
  that rejection.
- **Narration cadence vs event-driven state.** Fleet posts,
  reaction windows, and heartbeat obligations in the lanes
  rule conflict with parking and exception-only notification.
  Repealing them — including parked agents' heartbeat
  obligations — needs Khaled's explicit ruling; until then
  the cadence stands.
- **Coordinator identity.** Coordinator posting under the
  owner login conflicts with one bot identity per seat.
  Provisioning the coordinator bot is settings-only (below).
- **Board as state.** Status living in board comments
  conflicts with structured state in issues, labels, checks,
  and registers; board successor/freeze procedure is replaced
  only on approval.
- **Press/hold merge decisions** are replaced by gates plus
  merge queue only when the queue exists (deferred, below).
- **Identity-exception labels** are abolished as routine on
  approval; every action is attributable to a seat.
- **Prep/speculative inventory** without a consumer and an
  expiry date stops entering the queue on approval.
- **Not repealed:** D-0009 stands where this record does not
  name a conflict — settings-first sequencing, CODEOWNERS-
  required review deferred to 2027-02-01 or an org with
  teams, merge queue deferred to 2027-01-20, assignees/
  project-board state machine rejected, promotion to `main`
  only by Khaled's explicit approval at the time.

## Settings-only

These cannot land from a branch. Owner: Khaled. Each is
verified through the API after applying; described but
unverified means not yet enforced. Checklist and verify
calls: `docs/quality-gates.md` (sibling PR).

- Branch protection / rulesets on `dev`, then `main`: PR
  required, no direct or force push, Khaled emergency bypass.
- Required status checks: `verify` and
  `Postgres (migrate + db tests)`.
- Dismiss stale reviews on new head; 2 approvals from the
  reviewer pool, no single reviewer mandatory.
- Auto-merge off and merge queue off until Khaled rules on
  the T0/T1 conflict and the D-0009 deferral respectively.
- Bot identity per seat, including the coordinator; labels
  and project state machine.

## Unmapped U-items

No repo home exists yet for these; each waits for its named
trigger rather than landing as process ahead of need. Only
U-1 carries an ID in the source material; the rest are
listed without invented IDs.

- **U-1 — Bot-seat CODEOWNERS limitation.** Fleet seats are
  GitHub App bots, not users or teams, so they cannot be
  named as code owners or satisfy CODEOWNERS-required
  review. No in-repo fix; resolves only with an org with
  teams or a platform change. Recorded in
  [`.github/CODEOWNERS`](../../.github/CODEOWNERS).
- **Staging environment and DoD gate** — unmapped until the
  Phase 1 outcome; environments with protection rules.
- **Digest and metrics generation from API** — unmapped
  automation; mandatory once the digest replaces narration.
- **Duplicate-work detection at intake** — trigger: first
  duplicate incident.
- **Shared-file lock register** — trigger: first shared-file
  collision.
- **Assignment automation** — trigger: ready queue above 10
  tasks.
- **Cost metering per outcome** — trigger: agent spend
  material against outcome budgets.
- **Federation (sub-coordinators)** — trigger: more than 8
  active seats or concurrent owner-approved outcomes.

## Consequences of approval

On Khaled's approval this record becomes accepted, the
sibling PRs land in dependency order, settings are applied
and API-verified, and the repeals above take effect as
ruled. Until then every current rule — dual records, no
auto-merge, cadence, board — remains binding exactly as
written, and this record authorises no change by itself.
