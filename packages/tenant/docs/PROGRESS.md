# @avuny/tenant — Progress

Checkbox mirror of `IMPLEMENTATION-PLAN.md`. The plan says
what and why; this file says what is done, with evidence.
Spec: `SPEC.md`.

Counts at last refresh: 27 checkboxes, 3 checked, 24 open.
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
  DECISION NEEDED list (drafted 2026-12-27; Khaled review
  pending)
- [x] Draft `docs/IMPLEMENTATION-PLAN.md` — books
  COPY/ENHANCE/FIX/DELETE/ADD map pinned to books
  `a5915c8fb` (drafted 2026-12-27; review pending)
- [x] Draft `docs/PROGRESS.md` — this file (2026-12-27)
- [ ] SPEC judged/verified by Khaled; structure accepted
  as base for reusable SaaS packages (owner + date here)
- [ ] DECISION NEEDED ruled (§14): naming/split, vocabulary,
  RLS, member types, username, code/subdomain, access:mode,
  table prefix, workspace/branch, geo/currency, POS PIN,
  org-structure, system-role overrides, invitation id
- [ ] D-0007 amended if §14.1 ruling supersedes the
  tenancy+rbac split; #56/#57 folded or superseded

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

## S3 — Service

- [ ] Organizations + memberships + ownership (TN-SVC-1/2)
- [ ] Invitations (TN-DAT-5)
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

## S6 — Admin configuration

- [ ] Derived plan/feature/limit presentation (TN-ADM-1)
- [ ] Custom roles + override fallback (TN-ADM-2/3)

## S7 — Second-consumer proof

- [ ] Second product scaffolds with seeds/register only;
  time measured vs TN-PUR-2
