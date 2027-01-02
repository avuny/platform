# @avuny/tenant — Progress

Checkbox mirror of `IMPLEMENTATION-PLAN.md`. The plan says
what and why; this file says what is done, with evidence.
Spec: `SPEC.md`.

Counts at last refresh: 34 checkboxes, 4 checked, 30 open.
Recount in any PR that adds or flips items.

## Status legend

- `[ ]` not started
- `[~]` in progress (branch/PR exists, not merged)
- `[x]` done — merged PR plus evidence link recorded
  on the same line
- `[!]` blocked — blocker and owner named on the line
- `[-]` dropped — decision recorded on the line

## Update rule

A box is checked only when the work is merged and the
evidence (PR link, exact head SHA, CI status, and where
relevant the real-infrastructure proof) is written on the
same line. Board posts, chat claims and green unit tests
alone never check a box. Docs-phase boxes check on Khaled's
recorded ruling, named on the line. Dates are commitments
only when Khaled or the coordinator sets them; until then
this file records order, not deadlines.

## Docs (Gate G0)

- [x] Draft `docs/SPEC.md` — normative, TN-xxx-n ids,
  decisions list (drafted 2026-12-27; Khaled review
  pending)
- [x] Draft `docs/IMPLEMENTATION-PLAN.md` — books
  COPY/ENHANCE/FIX/DELETE/ADD map pinned to books
  `a5915c8fb` (drafted 2026-12-27; review pending)
- [x] Draft `docs/PROGRESS.md` — this file (2026-12-27)
- [ ] SPEC judged/verified by Khaled; complete Gate G0
  SPEC approved, structure accepted as base for reusable
  SaaS packages (owner + date here) — NOT approved yet
- [x] Package boundary approved: one `@avuny/tenant`,
  separate internal domains/exports, D-0007 amendment and
  #56/#57 reconciliation authorised — `khni` owner
  decision 8, 2026-12-31 (https://github.com/avuny/platform/issues/420#issuecomment-8253385924)
- [~] D-0007 amendment text + #56/#57 criteria map in
  PR #246 (docs only; #56/#57 not closed, close only on
  merged evidence)
- [~] Three SPEC gaps cured in text, awaiting exact-head
  review: exactly-one-owner mechanism (TN-DAT-3),
  cross-org role-assignment FK incl. NULL-org system
  roles (TN-DAT-6), org-scoped identity binding home =
  auth `scoped_organization_id` (TN-DAT-8); registry vs
  entitlements boundary TN-REG-9
- [ ] SPEC §14.2–§14.15 unresolved decisions ruled at
  Gate G0 (vocabulary, RLS, member types, scoped users,
  code/subdomain, access:mode, prefix, branches, geo,
  POS PIN, org-structure, invitation identifier,
  system-role overrides / D-0010) — each kept visible
  with question/alternatives/consequences/recommendation/
  migration/dependencies in SPEC §14
- [ ] Production code — forbidden until complete Gate G0
  SPEC approval (owner decision 8)

## S0 — Characterisation

- [ ] Evaluator/resolver/seed-sync/escalation semantics
  pinned from books as executable cases mapped to TN ids

## S1 — Registry core

- [ ] Register-module types + validation (TN-REG-5)
- [ ] Derivation: catalog, events, sidebar (TN-REG-3)
- [ ] Core modules organization/role/membership/invitation
- [ ] Erp register module compiles against registry core

## S2 — Schema + store (Gate G1: Khaled approves §6)

- [ ] Data model approved (owner + date here)
- [ ] Drizzle table definitions + memory store + port suite
- [ ] DB-level proofs: exactly-one-owner, same-org
  assignment, on real Postgres
- [ ] RLS policies + tx-local context + app/seed roles;
  foreign-row and no-context fail-closed proofs (TN-RLS-*)

## S3 — Service

- [ ] Organizations + memberships + ownership (TN-SVC-1/2)
- [ ] Organization-scoped users create/bind/disable/convert
  (TN-DAT-8)
- [ ] Invitations, general identifier (TN-DAT-5)
- [ ] Roles, statements, assignment, escalation (TN-SVC-4)
- [ ] Resolver/checker + cache immediacy (TN-SVC-5/7)
- [ ] Seed sync exact + idempotent (TN-SVC-6)

## S4 — Hono routes + middleware

- [ ] Route factory + OpenAPI shapes (TN-RTE-1)
- [ ] `requirePermission` + tenant context (TN-RTE-2)
- [ ] IDOR suite over HTTP (TN-SEC-1/4)

## S5 — Consumer proof (erp)

- [ ] Erp register module + seeds + composition root
- [ ] Party slice permission-gated on org context;
  staging proof per SPEC §12.7

## S5b — Optional branches

- [ ] Branch module behind enablement; disabled consumer
  proves zero tables/routes/permissions (TN-BRN-1)
- [ ] Enabled consumer: same-org branch assignment +
  branch-scoped visibility (TN-BRN-2)

## S6 — Admin configuration

- [ ] Derived plan/feature/limit presentation (TN-ADM-1)
- [ ] Custom roles + override fallback (TN-ADM-2/3)

## S7 — Second-consumer proof

- [ ] Second product scaffolds with seeds/register only;
  time measured vs TN-PUR-2
