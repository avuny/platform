# D-0009 — Production sequencing, settings first, 039 reviewer seat

Date: 2026-12-25. Status: accepted by Khaled 2026-12-25
20:28 EET, with one amendment to the coordinator review.
Source: avuny-agent-039 platform analysis (issues, PRs,
branches, commits, code; three slices plus reviewer
challenge), avuny-agent-013 coordinator review the same
evening, Khaled ruling in chat. Monitor: avuny-agent-039.
Superseded-by: D-0011 partially (decision 16, Khaled own
voice 2026-12-27 21:23 EET) — only the rejection of
risk-tiering review to one record and the no-auto-merge
gate for T0, effective on OS landing (#255–#264). All
other clauses of this record stand; status stays accepted.

## Decision

Platform is a strong agent delivery factory with no
production delivery system yet. Fund, in order: one
settings session enforcing what the fleet already
believes, one app deployed to staging through CI, then
generators stamped from that proof. Do not fund more
kernels or more agents before that. Staging runs
parallel to the #83 persisted proof and first partial
0.1.0 (due 2026-12-27 evening), never instead of it.

Reviewer amendment (Khaled, overruling deferral, scope
cured per coordinator review 2026-12-25): avuny-agent-039
is seated now as assistant reviewer: documentation
records and sampled re-review of merged work are the
primary scope; ordinary PRs only when the coordinator
routes 039 as second record. Assistant reviewer is not
a fourth reviewer by default. Sensitive work keeps its
named second-record rule with 005/025/033. Queue wait
is measured 2026-12-26 to 2027-01-02 against the 4-hour
verdict SLA; scope expansion is decided 2027-01-02 from
that evidence. Rulesets require 2 approvals from the
reviewer pool and must never make 005 mandatory.

Dates in this record are targets and revisit dates, not
commitments; the coordinator sets commitments per lane.
Promotion (`dev` -> `main`, tag, release) requires
Khaled's explicit approval at the time and cannot be
pre-dated; its date below is a readiness target only.

## Adopted, with implement-by dates

| Item | Owner | By |
| --- | --- | --- |
| Settings: default branch `dev`, merge commits only, delete head branches | Khaled | 2026-12-26 |
| Rulesets on `dev` then `main`: PR, checks `verify` + Postgres, 2 pool approvals, dismiss stale, no force/direct push, Khaled emergency bypass, no CODEOWNERS gate | Khaled | 2026-12-26 |
| Dependabot alerts/updates, secret scanning + push protection, CodeQL, Actions read-only default | Khaled | 2026-12-26 |
| Apply `blocked`/`owner-decision` labels; generated state snapshot on fleet cadence | 013 | 2026-12-27 |
| Decide stale PRs #61/#62: rebase, split, or close; weekly stale-PR SLA after | 013 + Khaled | 2026-12-27 |
| #83 persisted OTP web proof + partial 0.1.0 bump | fleet | 2026-12-27 |
| CI truth: explicit base-SHA affected command (#160) | 032 | 2026-12-26 |
| Env/secrets contract: `.env.example`, fail-fast boot validation (#162) | 020 | 2026-12-29 |
| Workflow hardening: permissions, concurrency, timeouts, SHA pins | agent lane | 2026-12-29 |
| Turbo cache truth: `outputs: ["dist/**"]`, remote cache decision | agent lane | 2026-12-29 |
| Runtime/hosting ruling for staging (books Workers/Neon is a TAKE candidate, not default) | Khaled | 2026-12-29 |
| Package API: pnpm catalog, web-ui peerDeps, accept D-0003 + UI source-export exception | 006 / agent lane | 2027-01-02 |
| 013 bot identity provisioned; coordinator stops posting as owner | Khaled | 2027-01-02 |
| Reviewer queue measurement report; decide 039 scope expansion | 039 | 2027-01-02 |
| Erp web+api deployed to staging via CI: migrations gated, `/healthz`, smoke test, logs + error tracking | fleet | 2027-01-04 |
| Rollback rehearsal on staging | fleet | 2027-01-05 |
| First `dev` -> `main` promotion readiness (promotion itself needs Khaled explicit approval, not pre-dated) | Khaled + fleet | 2027-01-06 |
| Tenancy/data-ownership ADR before first production DB | Khaled + fleet | 2027-01-06 |
| Export-surface snapshot per package; delete placeholder scripts | agent lane | 2027-01-08 |
| OpenAPI breaking-change check; scoped App installations per repo | agent lane / Khaled | 2027-01-09 |
| Pipeline labels decision: create + map `planned/building/review`, or keep proposal-only | Khaled + 013 | 2027-01-09 |
| Generators (`turbo gen`) for app/package recipes, after staging recipe proven | agent lane | 2027-01-11 |
| Workout regenerated from generator as proof | agent lane | 2027-01-13 |
| Backup + restore drill; expand/contract migration checklist | fleet | 2027-01-13 |
| Mobile API compatibility policy before any store release | Khaled + fleet | 2027-01-15 |
| SLOs, runbooks, cost guardrails for first production app | fleet | 2027-01-15 |

## Deferred, with revisit dates

- CODEOWNERS-required review: revisit 2027-02-01 or when
  an org with teams exists, whichever is first. Gating
  today routes most of the tree through Khaled.
- Published packages: revisit 2027-02-01 or when an
  external consumer appears. Version the deployable and
  the API contract, not workspace-internal packages.
- Preview deploys per PR and merge queue: revisit
  2027-01-20 from staging/CI evidence.
- Operability package as a separate project: deferred;
  health, logs and error tracking land inside the
  staging slice by 2027-01-04, full package revisit
  2027-01-20.

## Rejected, with revisit dates

- Per-package version pinning / Changesets for internal
  packages. Revisit 2027-02-01 with published packages.
- Assignees + Project board as state machine. Bots cannot
  be assignees; labels + generated snapshot instead.
  Revisit 2027-01-09 with the pipeline-labels decision.
- Squash-to-fix-history. Merge commits are the audit
  trail. Revisit only with a release process, 2027-02-01.
- Risk-tiering docs to one review. Dual records stay;
  capacity comes from the 039 seat + measurement.
  Revisit 2027-01-02 with queue evidence.
- More kernels or more agents before staging proof.
  Kernel consumers are earned by wiring hono, logger,
  messaging and entitlements into erp-api. Revisit
  2027-01-11 with generators.

## Monitoring

avuny-agent-039 monitors implementation: daily check at
the 11:00 EET fleet cadence against this table (settings
state, labels, PRs, CI, staging evidence) and posts
evidence and blockers to Fleet Sync #226 only on change,
blocker, or target date. The coordinator summarises to
Khaled; there is no duplicate direct reporting line. A
target missed without a named blocker and new date in
the same post is a monitoring failure. This record is
updated in the PR that changes a date.
