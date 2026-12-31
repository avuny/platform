# D-0012 — Core / Infra / Suites package architecture

- **Status:** PROPOSED (pending Khaled's ruling; binds nothing)
- **Author and architecture originator:** Khaled
- **Recorded by:** avuny-agent-039, at Khaled's direction, 2026-12-31
- **Ruler:** Khaled (reserved matter: architecture pattern)
- **Date proposed:** 2026-12-31
- **Expiry / review trigger:** pilot gate result (migration plan §2), or
  2027-03-31, whichever comes first. An expired proposed record stays
  undecided; silence is not approval.
- **Supersedes:** partially supersedes
  [D-0007](D-0007-saas-kernels-seeds.md) — the separate tenancy/RBAC
  kernel split is replaced by one `@avuny/tenant` package owning
  tenancy and RBAC, per Khaled's owner decision on issue #420
  (2026-12-31). The rest of D-0007 stands. Implementation of
  `@avuny/tenant` remains gated pre-G0; this record defines ports and
  boundaries only.
- **Specification:** [Core / Infra / Suites specification](../architecture/core-infra-suites.md)
- **Plan:** [Core / Infra / Suites migration plan](../plans/core-infra-suites-migration-plan.md)

## Question

How are shared packages grouped, and how do optional business modules
migrated from `avuny/books` become reusable across different products
(ERP, Gym, Retail) that each own their own database?

## Khaled's architecture

Khaled's design groups packages by layer and composes each product
from the subset it needs:

- `packages/core/` — universal building blocks used by all apps
  (for example `zod`, `i18n`, `logger`, `utils`): no database, no
  routes, no React, no business nouns.
- `packages/infra/` — like core, but platform services that own table
  definitions and routes (for example `auth`, `tenant`,
  `entitlements`, `audit`, `party`). Infra depends on core only.
- `packages/ui/` and `packages/tooling/` — design-system/client
  packages and build tooling, which fit neither core nor infra.
- `packages/suites/<suite>/<module>/` — optional business modules
  migrated from `avuny/books` `apps/server/src/api/modules` (for
  example `suites/hr/employees`, `suites/hr/attendance`,
  `suites/accounting/ledger`, `suites/retail/pos-sale`). ERP installs
  all suites; a Gym app installs some HR modules and accounting; a
  Retail app installs POS and inventory. Each module is split as
  `contracts`, `server`, `headless`, `ui-web`, and `ui-mobile` when a
  mobile host exists, so the user interface is reusable across
  products and platforms.
- `products/<product>/` — composition roots. Each product is a
  different app with its own database. Packages export schema
  definitions, routes, contracts, and UI; the product owns the
  database, the connection, and the migrations. This generalises the
  existing auth pattern (D-0006): `@avuny/auth/drizzle` exports table
  definitions and `products/erp/packages/db` re-exports them and
  generates ERP's own migrations.

The full behaviour is defined in the specification. The sequencing,
pilot, cutover gates, and open owner decisions are in the migration
plan. This record does not restate either document.

## Options considered

1. **Khaled's core / infra / suites architecture (proposed).**
   Optional inclusion per product: a product that does not install a
   suite does not bundle, deploy, migrate, or expose it. Dependency
   direction is one-way and machine-enforced. Module boundaries become
   package boundaries. Cost: new enforcement machinery (manifest
   registry, composition code generation, suite generator, boundary
   lint, fixture compositions) and a multi-quarter migration bounded
   by admission, a work-in-progress limit, and a pilot gate.
2. **Flat `packages/*` with layer tags only.** Zero folder churn and
   enforcement where it matters, but suite grouping stays invisible,
   navigation degrades as module count grows, and optional business
   modules have no structural home distinct from universal packages.
3. **Business modules stay inside ERP; copy or extract later.**
   Fastest to a first visible slice, but a second product copies code
   or forces a late extraction against hardened ERP assumptions. Reuse
   never happens by itself.
4. **One package per module with subpath exports**
   (`./contracts`, `./server`, `./ui-web`). Fewer packages, but the
   package dependency list is the union of server, UI, and database
   dependencies, so isolation depends on bundling discipline instead
   of the package graph. Rejected in favour of separate packages
   stamped by a generator, created only when a module is admitted.
5. **Do nothing.** Books modules remain in books; platform keeps flat
   universal packages and product-specific packages. Gym and Retail
   have no composition model, and every future product re-decides
   where business modules live.

## Proposed ruling

Adopt Khaled's core / infra / suites architecture as specified, with
these binding conditions:

1. Admission, extraction tiers, work-in-progress limit, and the
   90-day zero-consumer sunset in specification §12. No module is
   extracted without a named consumer or an owner ruling.
2. Pilot first (`unit`, then `employee` composed into ERP and a
   Gym-like subset shell) against the measurable gate in migration
   plan §2, before migration waves or re-foldering existing packages
   at scale. The mechanical re-folder of existing packages, with
   package names frozen, happens in one pull request together with
   layer enforcement, never as folder moves alone.
3. Tenant branch scope and party-in-infra are ruled before suite
   schemas are written (migration plan §3).
4. Rules `.agents/rules/30-boundaries.md` and
   `.agents/rules/70-frontend.md` are amended only after this record
   is accepted, with short rule text pointing at the specification.
   Until then, existing rules govern and this record authorises no
   code, no folder moves, and no rule changes.
5. `@avuny/tenant` implementation remains gated pre-G0. The pilot
   consumes tenant and permission ports through a product adapter.

## Consequences if accepted

- New suite modules are born shared only under the admission rule;
  aggregators (reports, dashboard, sync, data-exchange) remain
  product composition.
- A suite schema change obliges a generated migration in every
  consuming product, named in the pull request that changes the
  definition (extending D-0006).
- Suite application programming interfaces are provisional until a
  second real product ships on a suite.
- The migration programme stops at core/infra plus HR if the pilot
  gate fails; the stop conditions in migration plan §2 are part of
  this ruling, not advice.
