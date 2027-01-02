# Core / Infra / Suites — Migration Plan

Author and architecture originator: **Khaled**.
Recorded in the repository by avuny-agent-039 at Khaled's direction on 2026-12-31.
Status: **direction approved, document revision under owner review** — see
decision record
[D-0012](../decisions/D-0012-core-infra-suites-package-architecture.md) and
the owner ruling by `khni` on 2027-01-01
(https://github.com/avuny/platform/issues/420#issuecomment-8289482469).
The ruling approves the target architecture direction only. It does not
authorise merging PR #426 as-is, broad refactoring, tenant implementation
before G0, generator writes without approval, stable-identifier changes
without a compatibility plan, or migration/cutover without a data and
recovery plan. The architecture itself is defined in the
[specification](../architecture/core-infra-suites.md); this document
sequences the work, the pilot, the cutover gates, and the decisions that
remain open (§4).

---

## 1. Migration approach

Strangler pattern. Books is untouched until per-module cutover; books does
not consume platform packages during migration (that would couple release
trains). Extraction is copy-with-manifest until cutover. Books
`auth`/`role`/`organization*` never migrate as suites — they reconcile
into infra auth/tenant. Books data does not move during extraction;
platform products start on fresh DBs; data ETL is a later per-module step
under §3.

Books-first is binding ([D-0005](../decisions/D-0005-analyse-books-dont-invent.md)):
before extracting or redesigning any capability, inspect its Books
implementation, decisions, tests, comments, consumers, and known
operational behaviour. Existing behaviour, stable identifiers, seed/sync
semantics, and data relationships are preserved unless a change is
explicitly justified and approved (specification §2, §7; D-0012
compatibility clause).

Implementation is pilot-first and complexity-controlled: build only the
infrastructure required to prove independent product composition, schema
and migration ownership, dependency closure, routes and permissions,
entitlements, optional module installation, shared headless/UI
boundaries, and tenant isolation. Generators, registries, snapshots,
drift detection, and CI enforcement are introduced incrementally when
justified by the pilots.

### Phase 0 — Inventory and pilot design

Pin the Books `dev` SHA. Generate per-module inventory from the declared
dependency graph: routes, permissions, entitlement keys, tables, FKs,
contracts, web feature, i18n keys, sync entities, closure count. Audit
Party in Books (implementation, consumers, data relationships,
identifiers, migration implications) before any Party extraction; final
Party scope is an open decision (§4). Freeze discipline (§3) starts with
the first extraction.

### Phase 1 — Platform skeleton (only what the pilot needs)

Workspace globs per tier; layer metadata; boundary enforcement for the
pilot's paths; manifest validation for the pilot modules. The mechanical
re-folder of existing packages (names frozen) happens in one PR together
with layer enforcement, never as folder moves alone, and only under its
own approval — this plan authorises no broad refactoring by itself.
Composition codegen and suite generation arrive incrementally, justified
by pilot evidence; no generator writes without approval, and the
route-registry generator remains plan/dry-run only (specification §6).

### Phase 2 — Pilot: `unit`, then `employee`

1. **`unit`** — proves contracts/server/headless/ui-web/db/migrations/
   entitlement/i18n/composition at minimum risk, subject to the
   global-reference-data model in §2.1. Keep Unit as the pilot only if
   that model is explicitly defined and tested; otherwise select another
   low-coupling module.
2. **`employee`** — the real proof: tenant scoping, RBAC, org-structure
   and Party dependencies, Arabic/English behaviour. Composed into ERP
   and, where the required capabilities exist, Workout as the real
   second product ([D-0001](../decisions/D-0001-monorepo-shape.md));
   subset fixtures additionally prove optional-module absence, but test
   fixtures alone do not prove independent product composition.

The pilot consumes tenant/permission ports via a product adapter
(pre-G0 compliant, §3.4). Judge the pilot on employee, against the gate
in §3.3. If the second composition needs forks or ERP-specific hacks,
the boundary is wrong — fix it at one module, not seventy-six.

### Phase 3 — Waves, dependency order

Reference data → HR core (org-structure, leave, attendance) → inventory
(item, warehouse, stock-movement) → sales/purchase documents →
accounting/tax/payments → CRM and remaining HR → aggregators last as
product composition (dashboard/reports/data-exchange/sync). Each wave is
admitted per module (specification §12), work-in-progress limit held,
Books module frozen during its extraction. Future product directions
(Gym, Retail) do not create waves until approved as products (D-0001).

Stop condition: if pilot + fixtures do not prove composition value, stop
at core/infra + HR. Seventy-six modules is a multi-quarter programme;
the structure must earn each wave.

---

## 2. Pilot modules: current Books implementation and data treatment

### 2.0 Data scope classes

Every table a module owns is declared in its manifest as one of:

| Class | Meaning | Who creates/updates | Who consumes |
|---|---|---|---|
| **Global reference data** | Shared catalogue rows not owned by any tenant (Books `org_id = NULL`) | Platform/product operator through seed/admin paths defined in the pilot design; never tenant users | All tenants read; tenant-specific overrides, if any, are separate tenant-owned rows |
| **Tenant-owned** | Rows belonging to one organization/tenant | Users of that tenant, within their permissions | That tenant only; `tenant_id NOT NULL`, composite FKs (specification §7) |
| **Branch-scoped** | Tenant-owned rows additionally scoped to a branch | Users authorized for that branch (policy open, §4) | That branch within the tenant; `branchId` is requested scope, authorization decides |

Final global reference-data ownership and synchronization rules are an
open decision (§4), resolved in the Unit pilot design. No design may
silently convert global rows into tenant rows or the reverse.

### 2.1 Unit pilot

Current Books implementation (verified 2027-01-02 against
`avuny/books@dev` `58eea20ac6ef`):

- Server module `apps/server/src/api/modules/unit/` (24 files, including
  `SPEC.md`, service/repository/rules, seed, 6 route files); contracts
  `packages/contracts/src/unit/`; web feature
  `apps/web/src/features/unit-module/`. Sibling modules
  `unit-collection/` and `unit-conversion/` are separate server dirs in
  the same inventory product.
- Schema `packages/db/src/schema/item/unit.ts`: `units` (nullable
  `org_id` FK to organizations), `unit_collections` (`org_id` not null,
  `base_unit_id` FK), `unit_collection_units` (no `org_id`; scoped via
  the collection); `unit_conversions` in
  `packages/db/src/schema/item/unit-conversion.ts`.
- Permissions are stable identifiers to preserve: `read:unit`,
  `create:unit`, `update:unit`, `delete:unit`, `deactivate:unit`.
- Consumers: no server module imports the unit service/repository (zero
  of 57 module `deps.ts` files); unit's own wiring imports only core
  (role, activity-log, auth). Data-level consumers are the FK targets:
  `unit_collections.base_unit_id`, `unit_collection_units.unit_id`,
  `unit_conversions.from/to_unit_id`, `item_unit_prices.unit_id`, and
  `items` via its unit-collection composite FK and `base_unit_id`. A
  data-exchange descriptor (`data-exchange/descriptors/units.ts`) also
  consumes it. Unit is therefore small in code but not isolated in data:
  extracting `unit` alone either leaves collection/conversion behind or
  pulls in item-adjacent schema, and the admission record must state
  which, with the complete closure validated before extraction.

Constraints the design must satisfy:

- `org_id = NULL` means global system reference data: 29 system units
  seeded from `packages/contracts/src/unit/system-units.ts`, upserted by
  symbol where `org_id IS NULL`, never deleted, visible to every
  organization, and immutable (`UNIT_SYSTEM_IMMUTABLE`); custom units
  carry `org_id`. Do not blindly impose `tenant_id NOT NULL`. The pilot
  design states explicitly, per row class (§2.0), how system and custom
  records are represented, seeded, synchronized, and consumed, and tests
  that behaviour, including the partial unique indexes that split system
  vs org rows.
- Arabic naming is dual-written today: legacy nullable `name_ar` plus
  `name_translations` jsonb (map `ar` wins; disagreement is rejected).
  The target representation and round-trip behaviour are specified and
  tested; neither column is silently dropped.
- Keep Unit as the pilot only if the global/tenant/branch model above is
  explicitly defined and tested; otherwise choose another low-coupling
  pilot and record why.

### 2.2 Employee pilot

Current Books implementation (verified 2027-01-02 against
`avuny/books@dev` `58eea20ac6ef`):

- Server module `apps/server/src/api/modules/employee/` (25 files, 7
  route files, no `SPEC.md`); contracts
  `packages/contracts/src/employee/`; web feature
  `apps/web/src/features/employee-module/`. Schema
  `packages/db/src/schema/hr/hr-employees.ts` (`hr_employees`, `org_id`
  not null) plus child tables for bank accounts, contracts, emergency
  contacts, and job history; the employee repository touches only
  `hr_employees` and job history today, so ownership of the other child
  tables is confirmed in the admission record before extraction.
- Permissions are stable identifiers to preserve:
  `list/create/read/update/delete/read_sensitive/terminate:employee`.
  Sensitive fields (`national_id`, `birth_date`, bank data) are masked
  unless `read_sensitive:employee`, with a sensitive-read audit entry;
  that contract migrates with the module.
- Consumers: 11 product modules hard-depend on `hr_core` (attendance,
  leave, payroll, expenses, recruitment, onboarding, performance,
  training, self-service, reports, extras); 7 modules import the
  employee service/repository directly (hr-security, onboarding,
  performance, recruitment, reports, training, self-service).

Constraints the design must satisfy:

- The dependency closure includes **all** required related capabilities.
  The load-bearing couplings in Books today are: **hr-security** (a
  required scope-resolver port, `all | direct-reports | own`, defaulting
  to `own`, plus sensitive-read audit; hr-security imports the employee
  repository back, a managed cycle the target design must break by port,
  not reproduce), the **identity link** (`user_id` soft reference drives
  scope and self-service), role/entitlement gating (`hr_core` snapshot,
  `hr_scope` grants), and activity-log. A closure omitting hr-security
  or identity is incomplete and fails the pilot gate.
- Organizational Structure and Party are semantic, not enforced,
  dependencies today: `department_id`, `position_id`, `branch_id`,
  `manager_id`, `user_id`, and `party_id` are plain nullable uuids with
  no database FKs; department/position/branch are not validated by the
  service, and branch deletion deliberately lets references dangle.
  `party_id` is optional, validated as an active VENDOR through a port.
  The pilot design states explicitly whether the target adds FKs and
  validation for org-structure references (creating a hard dependency
  Books does not have, with Organizational Structure in the closure) or
  preserves soft references as a named, approved divergence; either way
  the closure is declared and validated, never assumed.
- Arabic naming is mandatory bilingual columns: `first_name_en`,
  `last_name_en`, `first_name_ar`, `last_name_ar` are all not null, with
  no `*_translations` map on `hr_employees`. Existing-data migration
  maps every `*_ar` field to its target representation and proves
  round-trip behaviour on representative Books data; the schema does not
  move without that data mapping and compatibility work.
- Employee references Party for canonical identity; employment data stays
  in HR. Employee is not an authenticated User (specification §4.1).
- Schema ownership, foreign keys, and the complete dependency closure
  are mapped before extraction: intra-module FKs, schema-only `./drizzle`
  FKs to declared required dependencies, and plain-ID references to
  optional modules (specification §7).

Party audit starting point (same Books pin): `party/` server module,
contracts, and web feature; schema
`packages/db/src/schema/party/parties.ts` owns `parties`, `party_roles`
(CUSTOMER/VENDOR only), `party_emails`, `party_phones`, `party_addresses`,
all tenant-scoped, with role-split permissions
(`create/read/update/delete:customer` and `:vendor`). At least 7 modules
consume it at wiring level (campaign, employee, lead, opportunity,
purchase-order, sales-order, sync) — a floor, not a census. The required
pre-extraction audit completes the consumer census, including schema FKs
into `parties`, before final Party scope is decided (§4).

### 2.3 Independent product database and migration ownership

Each product owns its database, migration history, connection, and
migration execution. Canonical module schema definitions are shared as
code; sharing definitions never implies sharing business data or
migration ownership. No shared business database between products, no
duplicated schema definitions, no suite-owned migration journals. A
schema change makes every consuming product's migration obligation
visible and verifiable, and the changing PR includes generated migrations
for all consuming products (specification §7, extending
[D-0006](../decisions/D-0006-shared-package-schema.md)).

---

## 3. Drift control, cutover, and gates

### 3.1 Tenant-cohort migration and cutover requirements

Do not migrate a module independently if its connected foreign-key data
remains in Books and the split would violate data ownership or integrity.
For an existing tenant, migrate the **complete required foreign-key
dependency closure as a cohort**, or establish a new-tenant path on the
new product database. Do not split connected business data for the same
tenant across systems unless an explicit, validated ownership boundary
and integration strategy have been approved.

Every module cutover plan includes:

- Data ownership and dependency mapping (schema, FKs, closure).
- Tenant cohort selection (internal → pilot tenant → staged cohorts,
  soak per step).
- Data loading and reconciliation: per-table/per-tenant counts and
  checksums, representative Books data, stable identifiers preserved
  (Books UUIDs where possible, else an external-id mapping).
- Referential-integrity verification across the migrated closure.
- Downtime or dual-write strategy, if applicable. Default is no
  dual-write: read-only dual-run, then a short write-freeze and final
  delta load.
- Cutover and stop conditions (below).
- Rollback or forward-recovery classification per capability (§3.2).
- Rehearsal and acceptance criteria (§3.3).

**Source pin + freeze clock.** Every module records
`source: avuny/books@<sha> <path>` in README + manifest. When extraction
starts, the Books module is frozen (label + notice); only
security/data-loss fixes land, each requiring a same-day port-or-waive
entry in the platform module's `DIVERGENCES.md` with expiry. Freeze
budget: 10 business days — exceed it and re-pin/rebase rather than
letting the gap grow.

**Contract snapshot CI.** A deterministic exporter emits canonical JSON
per module: routes+permissions, permission keys, entitlement keys, error
codes, i18n keys en/ar, tables/columns/FKs, dependsOn. Snapshot committed
in the module's contracts package with content hash. Platform CI
(blocking on module PRs): manifest/OpenAPI/permissions/i18n must match
the snapshot except allowlisted divergences, each with ruling reference
and expiry; expired allowlist = red CI. Existing identifiers in the
snapshot are preserved, never renamed to fit a prefix convention.

**Golden tests.** Fixture corpus per module: seeded scenarios → requests
→ expected status/body/error-code/i18n-key, captured from Books tests,
ids/timestamps normalised. Coverage floor: 100% of routes happy-path +
unauthenticated + wrong-tenant + entitlement-denied, plus top error
paths. Tenant-leak/RLS tests are part of the corpus. No corpus, no
cutover.

**Read-only dual-run.** Platform module on staging against read
replica/restored snapshot, shadow-comparing responses with Books. No
platform writes, no dual-write, ever, unless a cutover plan explicitly
approves a dual-write strategy. Floors: ≥7 days and ≥10k compared reads
(or full route×tenant-shape coverage for small modules), unexplained
diff rate <0.1%, every diff classified. Synthetic/consented tenant data
only; diffs logged as hashes/field names.

### 3.2 Rollback versus forward recovery

Each migrated capability is classified before cutover:

- **Rollback-capable:** platform writes emit outbox events from day one;
  during the rollback window (default 14 days) a reverse-sync adapter
  replays platform writes into Books idempotently; rollback = flip
  routing + replay + reconcile. Rollback is rehearsed, not asserted.
- **Forward-recovery only:** reverse sync is infeasible (accounting
  postings are the likely case). Forward-fix-only is **not an automatic
  default**: it requires explicit `khni` approval before the affected
  cutover, longer dual-run, and smaller cohorts, decided before
  extraction, not during an incident.

Stop triggers during rollout: error/latency regression vs Books
baseline, any tenant-leak signal, reconciliation mismatch, attributable
support spike → halt expansion, flip back if in the rollback window.

### 3.3 Rehearsal, verification, acceptance, stop conditions

Write cutover is a separate, explicit, per-module gate. All must hold:
golden corpus green; snapshot CI green with no expired waivers; dual-run
floors met; migration rehearsal passed twice (from-empty and
from-Books-dump transform, counts + checksums reconciled);
rollback/forward-recovery rehearsal passed; freeze within budget;
divergences empty or waived-with-expiry; tenant-cohort plan and stop
conditions recorded.

Pilot acceptance (go to wave 1 only if all hold):

- Independent product composition demonstrated (ERP + Workout where
  capabilities exist; fixtures alone are not proof).
- Canonical module schemas with independent product migrations.
- Complete, validated dependency closure (schema, runtime, composition).
- Correct routes, permissions, and entitlements, with stable
  identifiers preserved.
- Optional module absence without breaking the product.
- Reusable headless and UI boundaries (typed API port, injected adapter).
- Tenant isolation, including wrong-tenant and entitlement-denied probes.
- Correct global, tenant, and branch-scoped reference-data behaviour,
  including existing `org_id = NULL` records.
- Representative Books data loading and reconciliation, including
  Arabic-specific columns/translation behaviour for employee.
- Migration/cutover rehearsal with rollback or explicitly approved
  forward recovery.

Programme stop conditions (any one): freeze budget breached twice
consecutively; work-in-progress limit cannot be held; zero-consumer
sunset hits twice; pilot needs ERP hacks or forked screens; CI
affected-run/install time regresses beyond the agreed budget despite
cache. Response: stop intake, fix method or admission, or stop at
core/infra + HR. Pilot timebox, reviewers, and stop criteria are an open
decision (§4), set before pilot start.

### 3.4 G0 security verification is a prerequisite

No tenant implementation begins before G0 verification completes. RLS is
defence-in-depth, not a substitute for correct application
authorization. The exact PostgreSQL driver integration, tenant-context
propagation, transaction-local settings, and fail-closed behaviour are
verified by evidence, not assumed from documentation. Verification
covers:

- Tenant-context initialization and cleanup.
- Transaction-local context behaviour.
- Connection pooling (no context bleed between requests/tenants).
- Missing or invalid tenant context (fail closed).
- Cross-tenant access attempts.
- Branch-level authorization (`branchId` as requested scope only).
- Background jobs and non-HTTP execution paths.

Until G0 passes, the pilot consumes tenant/permission ports through a
product adapter; no tenant implementation is smuggled in under pilot
cover.

---

## 4. Decisions that remain open

Not decided by D-0012, this plan, or implementation. Each resolves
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

Ruled and no longer open: Core/Infra/Suites/Products direction with
`ui/` and `tooling/` separate; Party in Suites; branches in
Organizational Structure outside the tenant kernel; warehouse in
Inventory; one `@avuny/tenant` boundary with separate internal domains;
schema/runtime/composition dependency distinction; one authoritative
manifest + product-registration model; headless API-port boundary;
payments/entitlements/billing separation; Workout + ERP as the only
approved products; Books-first with stable identifiers and preserved
seed semantics.
