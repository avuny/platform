# D-0012 — Core / Infra / Suites package architecture

- **Status:** direction **approved with required document revisions**;
  this record and PR #426 are **not approved for merge** until the
  revisions and validation evidence are complete and reviewed. PR #426
  stays draft.
- **Author and architecture originator:** Khaled
- **Recorded by:** avuny-agent-039, at Khaled's direction, 2026-12-31;
  revised against the owner ruling below.
- **Ruler:** Khaled (`khni`, reserved matter: architecture pattern)
- **Ruling:** owner ruling on issue #420, 2027-01-01,
  https://github.com/avuny/platform/issues/420#issuecomment-8289482469
  and PR review
  https://github.com/avuny/platform/pull/426#issuecomment-8289501954
- **Date proposed:** 2026-12-31
- **Expiry / review trigger:** pilot gate result (migration plan), or
  2027-03-31, whichever comes first.
- **Specification:** [Core / Infra / Suites specification](../architecture/core-infra-suites.md)
- **Plan:** [Core / Infra / Suites migration plan](../plans/core-infra-suites-migration-plan.md)

## Question

How are shared packages grouped, and how do optional business modules
migrated from `avuny/books` become reusable across independently composed
products that each own their own database?

## Ruling

Khaled's Core / Infra / Suites / Products architecture is approved as
Avuny's target architecture, subject to the document revisions in the
ruling. Core holds framework-independent technical building blocks;
Infra holds universal platform capabilities; Suites hold reusable
business capabilities; Products are independent applications composing
what they need, each owning its composition, database, migrations,
configuration, policies, and deployment. The central rule is: reuse
business capabilities, not entire applications. The existing `ui/` and
`tooling/` categories remain separate. Behaviour is defined in the
specification; sequencing, pilot, and cutover gates are in the migration
plan. This record states the decisions and links to both; it does not
restate them.

This approval does **not** authorise: merging PR #426 as-is, broad
package refactoring, full implementation of the architecture, tenant
implementation before G0 verification, generator writes or repository
mutations without approval, changes to existing stable identifiers
without compatibility planning, or migration/cutover without the required
data and recovery plan. Implementation proceeds only through separately
scoped, reviewed, and validated pilot work.

## Package ownership decisions

- **Tenant and authorization — Infra.** `@avuny/tenant` is the shared
  tenant and authorization boundary: tenant identity and isolation,
  organizations and tenant membership, user-to-organization membership,
  roles and permission assignments, tenant-level authorization contracts
  and enforcement, tenant-scoped context and access evaluation. Tenancy
  and RBAC remain separate internal domains inside the one package
  boundary.
- **Party — Suites.** `@avuny/party` owns canonical business identities
  (Person, Organization as business party, lifecycle, common attributes,
  genuinely common contact/address, stable identifiers and
  identity-resolution contracts). Customer (Sales/CRM), Supplier
  (Purchasing), Employee (HR), and Gym Member (membership) remain
  separate concepts referencing Party. One company can be one Party with
  separate Customer and Supplier records. Employee/Customer is not
  automatically an authenticated User. A Books Party audit precedes
  extraction.
- **Branches and organizational structure — Suites.** The Organizational
  Structure module owns branches, business locations, hierarchy, and
  branch lifecycle/configuration. Tenant owns organization membership;
  integration is through explicit user-to-branch assignment and
  branch-access contracts. `branchId` is requested scope, not proof of
  authorization. No oversized Organizational Structure platform before a
  justified reuse requirement.
- **Warehouse — Inventory.** Warehouse is an inventory storage entity,
  distinct from branch; no universal Location model.
- **Other suites** (HR, Inventory, Sales, Purchasing, Accounting, CRM)
  are optional capabilities, never mandatory dependencies. A product
  installs only the modules it requires, with explicit, validated
  dependency closure.
- **Payments / entitlements / billing are separated:** payment
  infrastructure in Infra, entitlement evaluation in Infra,
  product-specific billing in business suites. No universal billing
  engine. Provider operations are not atomic with local transactions
  (reserve/confirm/idempotency/reconciliation); quotas are
  concurrency-safe and transactional; entitlement gates classify
  business effects, not HTTP methods.
- **Composition:** module manifests plus product registration are the one
  authoritative registration and composition model; no competing
  registries. Shared headless modules define typed API ports; each
  product generates its client from its composed OpenAPI and injects an
  adapter; `@avuny/api-client` stays independent infrastructure.

## Reconciliation with existing decisions

- [D-0001](D-0001-monorepo-shape.md) **stands**: approved products are
  Workout and ERP only. Gym and Retail are future directions/examples,
  never approved roots by architecture example. Workout is the real
  second-product composition test.
- [D-0005](D-0005-analyse-books-dont-invent.md) **stands, Books-first
  binding:** inspect Books implementation, decisions, tests, comments,
  consumers, and operational behaviour before extracting or redesigning;
  preserve existing behaviour unless a change is explicitly justified
  and approved.
- [D-0006](D-0006-shared-package-schema.md) **is extended, not
  superseded:** shared packages own table definitions, products compose
  them into their own databases. D-0012 generalises this from universal
  packages to suite modules, and adds the schema/runtime/composition
  dependency distinction: schema-only dependencies go through canonical
  `./drizzle` exports, are included in the validated closure, and never
  permit importing repositories, services, server/headless, or UI code.
  Sharing schema definitions never implies sharing data or migration
  ownership.
- [D-0007](D-0007-saas-kernels-seeds.md) **is partially superseded:**
  the separate `@avuny/tenancy` and `@avuny/rbac` package boundaries are
  reconciled into the one `@avuny/tenant` boundary (per Khaled's owner
  decision on issue #420, 2026-12-31, confirmed in the ruling), with
  tenancy and RBAC kept as separate internal domains. Workspace/space/
  branch layers remain outside the tenant kernel, now owned by
  Organizational Structure in Suites. `@avuny/tenant` implementation
  remains gated pre-G0.
  - **Billing package boundary superseded:** D-0007's single universal
    `@avuny/billing` kernel (invoices, payments, provider events,
    checkout, refunds, and webhook application in one package) does not
    carry over as a restriction. Its responsibilities split per ruling
    §8: provider adapters, webhook verification, event normalisation,
    and idempotency/provider-operation handling go to Infra payments;
    reusable entitlement evaluation (subscription access state,
    feature/module access, limits, quotas) goes to Infra entitlements,
    preserving D-0007's `@avuny/entitlements` direction there;
    product-specific commercial workflows (invoice, checkout, refund,
    and subscription/membership rules that differ per product) belong
    to the owning business suite, consuming payments and entitlements
    through ports. There is no universal billing engine and no single
    billing package owning all three responsibilities.
  - **What stands from D-0007:** the reusable-logic, per-product
    seeds/config principle; the provider port with gateway adapters
    behind it; product-supplied config (provider choice, owner-only
    credentials, price references, legal/tax details), now supplied to
    Infra payments and to suite billing respectively instead of one
    kernel; and the seed semantics in the compatibility clause below.
  - **Register-module preserved as the product-registration input:**
    module identity, capabilities, dependencies, routes, permissions,
    events, entitlement keys/limits, navigation, and i18n namespaces
    are owned by module manifests; installed-module selection, product
    roles/policies (including system roles), plans, prices, and
    trial/grace and entitlement configuration are owned by product
    registration. Permission, navigation, entitlement, and audit
    catalogues are derived from manifests plus product registration;
    there is no second handwritten registry. Registry labels remain
    message keys, not inline locales.
- [D-0004](D-0004-auth-contracts-subpath.md) **is superseded in one
  narrow part:** the catalogue home. Contracts purity stands
  unchanged (stable codes/keys only, never catalogues), and
  `@avuny/i18n` still owns locale resolution; but a reusable suite
  module owns its en/ar catalogues (server error catalogues in its
  `server` package `./intl`, shared UI copy in its `headless`
  package `locales/{en,ar}`) and the product registers catalogues
  for installed modules only, instead of all catalogues living in
  the product api intl layer. Product-owned copy stays in product
  intl. Rule home amended in the same change:
  `.agents/rules/30-boundaries.md` (i18n section), with
  `docs/frontend-standards.md` row 9 reconciled.
- [D-0009](D-0009-production-sequencing-and-reviewer-seat.md) **stands:**
  production sequencing and the App-Shell-first direction are unchanged;
  issue #346 is not blanket approval for every proposed generator or
  implementation detail. The existing route-registry work remains
  authoritative and its generator stays plan/dry-run only; no generator
  writes without separate approval.

No other decision is superseded by this record. D-0010 remains reserved
by its open PR and D-0017 is untouched; neither is overwritten or
removed by PR #426.

## Compatibility clause

Existing Books behaviour and stable identifiers are preserved.
Permission, route, and OpenAPI operation identifiers are potentially
external contracts: they are not renamed or prefixed solely for a new
naming convention, and any identifier change requires a documented
compatibility and migration plan. Existing data relationships and
migration requirements are preserved. Seed and synchronization semantics
stay as established in Books: system-role permission statements
synchronize per the authoritative definitions; existing role records,
including custom roles, are never deleted; stale permission statements
are removed per existing Books behaviour (not silently additive-only);
entitlement catalogue synchronization does not overwrite operator-managed
display data; starter plans remain insert-only; navigation derives from
the authoritative registration model. No new generic synchronization
strategy replaces these without an explicit decision and migration plan.

## Pilot-first and security gate

Implementation is pilot-first: `unit`, then `employee`, proving
independent product composition (ERP plus Workout where capabilities
exist; fixtures alone do not prove composition), canonical schemas with
independent product migrations, validated dependency closure, routes/
permissions/entitlements, optional-module absence, headless/UI
boundaries, tenant isolation, global/tenant/branch-scoped reference-data
behaviour, representative Books data loading and reconciliation, and a
migration/cutover rehearsal with rollback or explicitly approved
forward recovery. Only infrastructure the pilots justify is built;
generators, registries, snapshots, drift detection, and CI enforcement
arrive incrementally.

No tenant implementation begins before G0 security and database
verification: tenant-context initialization/cleanup, transaction-local
behaviour, connection pooling, missing/invalid context fail-closed,
cross-tenant attempts, branch-level authorization, and background-job
paths. RLS is defence-in-depth, not a substitute for application
authorization.

## Options considered

1. **Khaled's core / infra / suites architecture (approved direction).**
   Optional inclusion per product; one-way dependency direction;
   module boundaries become package boundaries. Cost: enforcement
   machinery and a multi-quarter migration, bounded by admission, a
   work-in-progress limit, and the pilot gate.
2. **Flat `packages/*` with layer tags only.** Zero folder churn, but
   suite grouping stays invisible and optional business modules have no
   structural home distinct from universal packages.
3. **Business modules stay inside ERP; copy or extract later.** Fastest
   to a first slice, but a second product copies code or forces late
   extraction against hardened ERP assumptions.
4. **One package per module with subpath exports.** Fewer packages, but
   the dependency list is the union of server, UI, and database
   dependencies, so isolation depends on bundling discipline instead of
   the package graph.
5. **Do nothing.** Books modules remain in Books; every future product
   re-decides where business modules live.

## Unresolved decisions

Open, not decided by this record or by implementation; each resolves
through a focused decision when its design is ready:

| Open decision | Owner / approval point |
|---|---|
| Exact branch membership and branch-level authorization policy | `khni`, when Organizational Structure design is ready |
| Final Party extraction scope and Books migration details | Books Party audit first, then `khni` |
| Final global reference-data ownership and synchronization rules | Unit pilot design, then `khni` |
| Exact RLS driver integration and G0 verification | G0 evidence, then `khni` before tenant implementation |
| Subscription lifecycle and entitlement policy details | Entitlements design, then `khni` |
| Audit retention and privacy requirements | Audit design, then `khni` |
| Pilot timebox, reviewers, and stop criteria | Coordinator routing + `khni` before pilot start |
| Payment-operation recovery and reconciliation policy | Payment-infra design, then `khni` |
| Approval of any forward-fix-only migration | `khni`, explicitly, before affected cutover |

## Consequences

- New suite modules are born shared only under the admission rule
  (specification §12); aggregators remain product composition.
- A suite schema change obliges a generated migration in every consuming
  product, named in the pull request that changes the definition.
- Suite APIs are provisional until a second real product ships on a
  suite.
- The migration programme stops at core/infra plus HR if the pilot gate
  fails; the plan's stop conditions are part of this ruling.
