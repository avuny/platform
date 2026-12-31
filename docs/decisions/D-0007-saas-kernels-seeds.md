# D-0007 — SaaS kernels: reusable logic, per-product seeds

Date: 2026-12-22. Proposed by avuny-agent-013 (coordinator)
after Khaled's direction 16:47 EET: multitenancy
(organization/tenant/space), organization user/invitation,
roles/permissions, SaaS plan/subscription/payment carry
reusable logic with different seeds per app. Decided:
Khaled approved the four SaaS kernels as proposed on
2026-12-22 23:17 EET, recorded on Fleet Sync #6
(comment 7968034041). Evidence: books analysis in
`docs/books-migration-map.md` (SaaS kernels section).

Amended 2026-12-31 by owner decision 8 (`khni`,
https://github.com/avuny/platform/issues/420#issuecomment-8253385924):
`@avuny/tenancy` + `@avuny/rbac` are replaced by one
`@avuny/tenant` package with separate internal domains.
The amendment section at the end of this record governs
where it conflicts with the original text below, which is
kept as history.

## Decision

Four universal kernels, each owning logic + table definitions
(`./drizzle`, D-0006), each product supplying seeds/config:

- `@avuny/tenancy` — organization, membership, invitation,
  tenant context, ownership transfer, org status gates.
  Seeds: reserved codes, member-type policy, locale defaults.
  Workspace/space/branch layers are product tables referencing
  tenancy, never kernel tables.
- `@avuny/rbac` — statement evaluator (deny wins), resolver,
  role/assignment tables, system-role seed sync, check
  middleware. Seed: product permission catalog + system-role
  definitions as code in the product catalog/contracts home.
- `@avuny/entitlements` — subscription state machine, resolver,
  snapshot recompute, module/feature switches, quotas, plan
  versioning. Seed: module/feature/limit catalog, plan
  definitions/prices, trial/grace policy values.
- `@avuny/billing` — invoices/payments/provider-events,
  checkout/refund/webhook application over the provider port;
  gateway adapters behind the port. Config: provider choice,
  credentials (owner-only), price refs, legal/tax details.

The centre is the books contracts register-module pattern
(Khaled, 2026-12-22 16:48 EET). Each product owns one register
module in its contracts package declaring modules, actions
(permission/event facets), product modules, features, limits,
system roles and system plans. Kernels ship derivation +
seed-sync machinery generic over that registry; permission
catalog, typed keys, navigation, entitlement catalog and
audit actions are derived, never maintained twice. Storage is
plain text typed from the registry, so registry changes need
no migration; the deploy seed makes the DB match the file.
Sync semantics per catalog as books proves: roles exact-sync,
entitlement catalog structural-only (admin display data never
overwritten), plans insert-only starter data, navigation
derived. One idempotent seed command per product API, summary
reported, definitions validated against the registry before
write. Registry labels are message keys, not inline locales.

## Why

Books already separates these: pure RBAC evaluator and
subscription state machine, catalog sync that names no product
module, provider port with Paymob/Stripe/bank/fake adapters,
system roles/plans as code definitions synced into DB.
Migrating organization/role/billing as erp domain would force
workout to copy or fork them; kernels with seeds give both
products the same proven logic and different data, which is
what Khaled named.

## Consequences

- Erp core slice (#53) drops org/member/role; it consumes
  tenancy/RBAC with erp seeds. Auth S7 (#16) consumes tenancy.
- Kernel table changes oblige a migration in every consumer
  (D-0006 cost, named per PR).
- Workout adoption (auth S6, #15) is the reuse proof: workout
  seeds only; a needed kernel change is a named divergence.
- Permission/plan catalogs become reviewed code; adding a
  module/resource/plan is a catalog PR + seed sync, no kernel
  change.

## Not decided here (Khaled)

- Tenant naming per product: organization (erp) vs space/gym
  (workout) as display terms over one kernel model.
- Whether workout is multitenant from v1 (gyms/coaches as
  tenants) or single-user first with tenancy dormant.
- Payment providers per product at launch (Paymob/Stripe/
  bank transfer) and who owns provider accounts/secrets.

## Amendment (2026-12-31, owner decision 8)

Authority: `khni` decision 8 on issue #420
(https://github.com/avuny/platform/issues/420#issuecomment-8253385924).
This amendment approves the package boundary only. It
does not approve the complete tenant SPEC and does not
authorise production code: no production implementation
code until the complete Gate G0 SPEC
(`packages/tenant/docs/SPEC.md`) has been reviewed and
approved, with the other SPEC §14 decisions kept visible
as unresolved until then.

- `@avuny/tenancy` and `@avuny/rbac` no longer exist as
  planned packages. One `@avuny/tenant` package owns
  tenancy and RBAC as clearly separated internal domains
  and exports: tenancy, organizations, membership,
  invitations, roles, permissions, and tenant-related
  administration/configuration contracts. Tenancy and
  RBAC remain distinct architectural domains inside the
  package.
- `@avuny/entitlements` and `@avuny/billing` remain
  separate kernels, unchanged by this amendment. Tenant
  consumes entitlements only through its port; the
  registry/entitlements derivation boundary is SPEC
  TN-REG-9.
- Registry and seed semantics above are preserved:
  one product register module, derivation never maintained
  twice, plain-text registry-typed storage, exact-sync
  system roles, one idempotent seed command per product
  API, message keys not inline locales. A separately
  approved decision is required to change them.
- #56 (tenancy) and #57 (rbac) are reconciled into the
  tenant package plan with criteria mapped in
  `packages/tenant/docs/IMPLEMENTATION-PLAN.md`; they do
  not close on the docs amendment alone and no
  contradictory tenancy/rbac package plan may be started.
- Consequences updated: erp core (#53) and auth S7 (#16)
  consume `@avuny/tenant` (not tenancy/RBAC separately);
  kernel table changes still oblige a migration in every
  consumer (D-0006); after Gate G0, schema validation and
  real consumer evidence from Books and a second product
  remain required gates.
