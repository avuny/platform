# Core / Infra / Suites — Package Architecture Specification

Author and architecture originator: **Khaled**.
Recorded in the repository by avuny-agent-039 at Khaled's direction on 2026-12-31.
Status: **direction approved, document revision under owner review** — see
decision record
[D-0012](../decisions/D-0012-core-infra-suites-package-architecture.md) and
the owner ruling by `khni` on 2027-01-01
(https://github.com/avuny/platform/issues/420#issuecomment-8289482469).
The ruling approves this target architecture direction only: it is not
approval to merge PR #426, begin unrestricted implementation, refactor
broadly, implement `@avuny/tenant` before the G0 security gate, write with
generators without approval, change stable identifiers without a
compatibility plan, or migrate/cut over without a data and recovery plan.
PR #426 stays draft until the required revisions and validation evidence
are complete and reviewed.
Evidence base: `avuny/platform@dev` `c562bc2` (rebase base for this
revision), `avuny/books@dev` `22f11d8fa1eb` at first recording (the
migration source; `avuny/books@main` is a stale release snapshot). Pilot
module evidence is re-pinned in the
[migration plan](../plans/core-infra-suites-migration-plan.md).

This document defines the architecture: layers, package anatomy, composition,
database ownership, cross-module interaction, user-interface contract, admission,
and enforcement. Sequencing, pilot, cutover, and gates live in the
[migration plan](../plans/core-infra-suites-migration-plan.md). The decision
record states the question, the options, and the ruling; this
specification defines the behaviour a reviewer checks a pull request against.

---

## 1. Purpose

One monorepo, many products. The approved products are **Workout and ERP**
only ([D-0001](../decisions/D-0001-monorepo-shape.md) remains authoritative
for product scope). Gym and Retail appear in this document only as future
product directions and composition examples; they are not approved product
roots and must not become ones through architecture examples. Products are
**different apps with different databases**, composed from shared packages:

- **Core** — framework-independent technical building blocks and shared
  primitives, without business-domain ownership.
- **Infra** — universal platform capabilities products require:
  authentication, tenant isolation, authorization, audit infrastructure,
  entitlement evaluation, payment infrastructure.
- **Suites** — reusable, optional business capabilities (Party, HR,
  accounting, inventory, sales, purchasing, CRM…). A product installs only
  the modules it needs, including their explicitly declared dependency
  closure.
- **Products** — independent applications and composition roots. Each
  product owns its application composition, database, migrations,
  configuration, policies, and deployment lifecycle.

The central rule: **reuse business capabilities, not entire applications.**
A shared package must have a clearly defined responsibility and a real
reason to be shared; code is not moved into shared packages merely to
reduce duplication or create an abstract architecture. A module must not
know which product consumes it: product-specific behaviour is supplied
through explicit configuration, capabilities, ports, and composition, never
product-identity checks or accumulated boolean flags. The existing `ui/`
and `tooling/` categories remain separate and are not forced into the four
architectural layers.

Packages export **schema definitions, routes, contracts and UI**. Products own **the database**. This is the pattern already proven in platform today: `@avuny/auth/drizzle` exports auth table definitions; `products/erp/packages/db` re-exports them, generates ERP's own migrations, and runs them against ERP's `DATABASE_URL`. Suites generalise that pattern.

Non-goals: microservices (suites are modules in one product process/DB), shared data across products (suite reuse shares code, not rows), publishing packages externally (internal `workspace:*` until a named trigger).

---

## 2. Principles

1. **Dependency direction is one-way:** `core → infra → suites → products`. Enforced by lint/CI from package metadata, not by folder convention.
2. **Optional means optional closure.** A module declares its required modules; installing it installs its closure. a future Gym-like subset ≈ 10 modules, a Retail POS subset ≈ 20, ERP all admitted modules; Workout installs infra only until a suite is justified. Composition fails fast if the closure is incomplete.
3. **Product owns the DB.** Packages never own a connection, a migration journal, or a `DATABASE_URL`. They export schema definitions; the product generates and runs its own migrations.
4. **No server-to-server imports between suites.** Cross-module interaction is contracts, injected ports, or outbox events (§8). This makes package cycles structurally impossible.
5. **Manifest is the registration mechanism.** Every module self-registers permissions, routes, tables, nav, i18n, entitlements, sync entities. No central registry edited by hand, no filesystem auto-discovery.
6. **Migrate on demand, prove by pilot.** Modules become suites only when admitted (§12), at most 2 in flight. Structure earns each wave through a measurable gate.
7. **Provisional until second consumer.** A suite API is not frozen until a second real product ships on it. Breaking changes inside the monorepo are allowed and expected.
8. **Three dependency kinds, never conflated** (§7): schema dependencies, runtime dependencies, and product composition dependencies are declared and validated separately. A schema-only dependency never grants runtime access.
9. **Books-first, identifiers stable** ([D-0005](../decisions/D-0005-analyse-books-dont-invent.md)): before extracting or redesigning an existing capability, inspect the Books implementation, decisions, tests, comments, consumers, and known operational behaviour. Existing behaviour and stable identifiers (permission, route, OpenAPI operation, seed/sync semantics) are preserved unless a change is explicitly justified and approved; an identifier change requires a documented compatibility and migration plan.
10. **Pilot-first, machinery on evidence.** Build only the infrastructure required to prove composition, schema/migration ownership, dependency closure, routes/permissions, entitlements, optional installation, headless/UI boundaries, and tenant isolation. Generators, registries, snapshots, drift detection, and CI enforcement are introduced incrementally when the pilots justify them — not generic machinery for hypothetical requirements.

---

## 3. Structure

```text
packages/
  core/                     # no DB, no routes, no React, no business nouns
    zod/  i18n/  logger/  utils/  contracts/        # contracts = common/errors only
  infra/                    # platform services; depends on core only
    auth/                   # identity: credentials, OTP, sessions
    tenant/                 # tenant isolation + RBAC: separate internal domains, one package
    entitlements/           # pure kernel + DB store adapter
    audit/                  # append-only activity log
    payments/               # provider adapters, webhook verification, idempotency
    attachment/  jobs/  messaging/  sync-server/
  ui/                       # design system + client kit
    web-ui/  mobile-ui/  ui-tokens/  api-client/
  tooling/
    lint-config/  tsconfig/  test-support/  db-tools/
  suites/                   # optional business modules; suite = namespace, never a package
    party/                  # @avuny/party: canonical business identities (Suites, not Infra)
    hr/
      employees/
        contracts/          # @avuny/hr-employees-contracts
        server/             # @avuny/hr-employees-server
        headless/           # @avuny/hr-employees-headless (shared logic)
        ui-web/             # @avuny/hr-employees-ui-web
        ui-mobile/          # @avuny/hr-employees-ui-mobile (only when a mobile host exists)
      attendance/  leave/  org-structure/  ...
    accounting/
      ledger/  expenses/  tax/
    inventory/
      item/  warehouse/  stock-movement/
    retail/
      pos-sale/
    sales/  purchasing/  crm/  ...
products/
  erp/      { api, web, mobile, admin, packages/{db,contracts,domain} }
  workout/  { ... }   # approved second product (D-0001), composition test
  # gym/, retail/ — future directions only, not approved roots (D-0001)
```

Rules:

- A suite is a **namespace, never a package**. There is no `@avuny/suite-hr` barrel or preset; presets become all-or-nothing and defeat subset selection. Composition is explicit in the product.
- Group directories (`core/`, `suites/hr/`, `suites/hr/employees/`) contain no `package.json`.
- Workspace globs are explicit per tier (`packages/core/*`, `packages/infra/*`, `packages/ui/*`, `packages/tooling/*`, `packages/suites/*/*/*`), never `packages/**`.
- Existing flat packages keep their names (`@avuny/<name>`) when re-foldered: zero import churn, path references only. The re-folder happens in one mechanical PR, in the same PR as layer enforcement (§13), never alone.
- Aggregators — reports, dashboard, sync, data-exchange, self-service — are **not suites** (§10).

### Layer definitions (by rule, not by usage)

| Layer | May depend on | Must never |
|---|---|---|
| `core` | core | DB, routes, React, business nouns, infra/suites/products |
| `infra` | core; other infra **contracts only** | suite/product code; another infra package's server/drizzle |
| `ui` | core, ui | server code, drizzle/pg, business modules |
| `tooling` | — | runtime product code |
| `suites/*/contracts` | core (zod) | DB, React, server/headless/ui of any module |
| `suites/*/server` | core, infra contracts, own contracts, other suites' **contracts only**, plus declared **schema-only** `./drizzle` exports (§7) | another suite's server/headless/ui, repositories or services, React, product code, global `db` |
| `suites/*/headless` | core, own contracts | DOM, React Native, router, design systems, server/db |
| `suites/*/ui-web`, `suites/*/ui-mobile` | core, ui, own contracts, own headless | server/db, router, app shell, global stores, another suite's internals |
| `products/*` | anything | — (composition root; wires ports, DB, routes, nav, i18n) |

`hono` is a server-framework adapter: it lives in infra (server runtime), not core, because web/mobile never import it. Tier is defined by dependency/runtime rules, not by "used in all apps".

---

## 4. Infra boundaries

Infra is a DAG of single-concern packages, not a god-layer. Each owns one concern; cross-imports are contracts-only; the product wires implementations on one DB.

| Package | Owns | Must not own |
|---|---|---|
| `infra/auth` | Identity: identifiers, credentials, OTP, sessions, social, account deletion | Orgs, memberships, roles, plans |
| `infra/tenant` (`@avuny/tenant`) | Tenant identity and isolation, organizations and tenant membership, user-to-organization membership, roles and permission assignments, tenant-level authorization contracts and enforcement, tenant-scoped context and access evaluation. Tenancy and RBAC are **separate internal domains** with clear responsibilities, contracts, and exports inside one package boundary — not one undifferentiated implementation | Identity credentials, branches/org-chart, billing |
| `infra/entitlements` | Pure decision kernel (resolver, subscription machine, snapshot) + DB store adapter (`./drizzle`, `./hono`); subscription access-state evaluation, feature/module access, usage limits and quotas | Plan catalogue, prices, trial policy (product data/policy); product-specific billing rules |
| `infra/audit` | Append-only activity log, action-key registry types | Business meaning of actions (suites declare keys) |
| `infra/payments` | Payment provider adapters, webhook verification, event normalization, idempotency and provider-operation handling, payment integration contracts | Product-specific billing (suites); entitlement evaluation |
| `infra/{attachment,jobs,messaging,sync-server}` | Platform services | Business workflows |

Disambiguations that prevent god-infra:

- **Tenant org ≠ org-structure.** Tenant is the organizational and security ownership boundary. Branches, business locations, departments, positions, and reporting lines are business-domain concepts owned by the Organizational Structure suite module (§4.1), referencing tenant by `tenantId` only. One ERP company can have several branches; one Gym company several locations; multiple independently owned legal entities have separate tenants. These concepts must not be conflated.
- **Identity ≠ membership.** Auth proves who; tenant says which orgs they belong to and with what role. Membership references `identityId` as a plain column; product DB composition adds the FK. Tenant never imports auth server code.
- **Entitlements is both pure and DB-backed, layered.** Pure kernel decides; adapter persists; product owns plans/seeds; product-specific billing lives in suites (§9). Suites see only the `EntitlementGate` port.
- **Party is a Suites capability, not Infra** (§4.1). Canonical business identity is reusable business capability, not universal platform infrastructure.
- `@avuny/tenant` implementation remains gated pre-G0 per owner decision. This spec defines tenant **ports** now; the pilot runs on a product adapter. No tenant implementation is smuggled in. The exact PostgreSQL driver integration, tenant-context propagation, transaction-local settings, and fail-closed behaviour must be verified before tenant implementation proceeds (migration plan, G0); RLS is defence-in-depth, not a substitute for correct application authorization.

### 4.1 Suites ownership: Party, Organizational Structure, warehouse

**Party — Suites, `@avuny/party`.** Party is a first-class reusable
business capability. It owns canonical business identities: Person,
Organization as a business party, party identity and lifecycle, common
identity attributes, shared contact and address capabilities where
genuinely common, and stable identifiers and identity-resolution
contracts. Other business modules reference Party rather than creating
independent copies of the same person or company identity. Party must not
become a container for every attribute that relates to a person or
organization; these remain separate business concepts, referencing Party
while keeping their specialized data in their own modules:

- **Customer** — Sales/CRM: customer account, credit limit, pricing,
  receivables configuration.
- **Supplier** — Purchasing: supplier account, payment terms, payables
  configuration.
- **Employee** — HR: employment status, job position, salary, employment
  lifecycle.
- **Gym Member** — the membership capability: membership plans, renewals,
  membership status. (Future direction; not an approved product, D-0001.)

A company that is both customer and supplier is one Party identity with
separate Customer and Supplier business records. An Employee or Customer
must not automatically be treated as an authenticated User; authentication
and tenant membership remain Infra responsibilities. Before extracting
Party, an audit of the existing Books implementation, its consumers, data
relationships, identifiers, and migration implications is required; the
final extraction scope is an open decision (§14).

**Organizational Structure — Suites.** Branches and business locations
are reusable business-domain capabilities, not universal tenant-kernel
entities. The Organizational Structure module owns branches and business
locations, organizational hierarchy where applicable, branch identity,
lifecycle and status, and shared branch-level configuration and contracts.
The boundary: Tenant owns organization membership; Organizational
Structure owns branch entities and their business lifecycle; the two
integrate through explicit contracts for user-to-branch assignments and
branch-level access; authorization evaluates whether a user may access the
requested branch; data-access operations enforce the resulting scope. A
`branchId` in request context is only a requested scope, never proof of
authorization. Do not build an oversized Organizational Structure platform
prematurely: extract and implement the suite when a justified reuse
requirement exists, preserving the ownership boundary and avoiding
coupling branch behaviour to the tenant kernel until then. Exact branch
membership and branch-level authorization policy is an open decision
(§14), to be resolved before affected suite schemas are designed.

**Warehouse — Inventory.** Warehouse and inventory storage concepts are
owned by Inventory. A warehouse may be associated with a branch, but a
warehouse is not another name for a branch. Distinguish: Organization
(business or legal entity), Branch (operational business unit or site),
Warehouse (inventory storage and operational entity), Location (physical
or logical, ownership defined by the relevant business domain). No
universal Location model combining unrelated concepts without a clear
domain contract.

**Other suites** — HR and employee management, Inventory and warehouse
management, Sales and customer accounts, Purchasing and supplier
accounts, Accounting and financial operations, CRM and customer
relationships — are business capabilities, not mandatory dependencies of
every product. A product installs only the modules it requires; their
dependency closure is explicit and validated (§6, §7).

### Scope

Every request carries a scope object, never a bare `orgId`:

```ts
interface RequestScope {
  actorId: string
  tenantId: string
  branchId?: string        // present when product/module declares branch scope
  membershipId: string
  locale: string
}
```

Each module declares `scope: 'tenant' | 'branch-optional' | 'branch-required'` in its manifest; columns, RLS and UI props follow the declaration. Branch ownership is ruled: branches belong to Organizational Structure in Suites, outside the tenant kernel (§4.1). `branchId` in the scope object is a **requested** scope; authorization must evaluate branch access before any data-access operation enforces it, and tenant isolation must remain enforceable independently of whether a branch is present. Modules declare their required scope; the exact branch membership and authorization policy remains open (§14) and must be resolved before affected suite schemas are designed — retrofitting `branch_id` across tables is the expensive path.

---

## 5. Suite module anatomy

At most five packages per module (contracts, server, headless, ui-web, ui-mobile), typically four, created only when the module is admitted and migrated, stamped by the generator (§13). Extraction tiers (§12) may create fewer.

```text
packages/suites/hr/employees/
  contracts/   @avuny/hr-employees-contracts
               zod schemas, DTOs, permission keys, error codes, events,
               i18n keys + namespace, translatable-field declarations,
               manifest (pure data), config schema
  server/      @avuny/hr-employees-server
               hono routes, service, rules, repository, deps.ts (ports),
               db/schema.ts exported as ./drizzle, ./intl error catalogues,
               manifest extension (routes, tables, jobs, seeds), testing fakes
  headless/    @avuny/hr-employees-headless
               *-api.ts adapter, screen hooks, view models, copy hooks,
               pure rules, locales/{en,ar}.json (shared copy). No DOM, no React Native, no design system.
  ui-web/      @avuny/hr-employees-ui-web
               screens, components, forms on @avuny/web-ui
  ui-mobile/   @avuny/hr-employees-ui-mobile   (only when a mobile host exists)
               screens, components, forms on @avuny/mobile-ui
```

- There is never a fourth `db` package per module. Schema definitions live in `server`, exported as `./drizzle`.
- Naming is explicit by platform: `ui-web` and `ui-mobile`, never a generic `ui` (ambiguous: which platform? and easily confused with the design-system packages `packages/ui/web-ui` / `mobile-ui`, which suite UI depends on but is not). Shared logic lives in `headless`, a separate package from day one for tier-3 modules, so `ui-mobile` later is an addition, not a refactor of `ui`. `ui-mobile` is created only for a named mobile product with an explicit screen list — it mirrors needed screens (list/details/approve), never the whole web surface. Markup is written per platform; headless logic is shared once.
- Reference-data modules (unit, geo, payment-term…) share one generic CRUD ui driven by field descriptors instead of a bespoke ui package each.
- Books modules already have this shape internally (`service / repository / rules / permissions / deps.ts / hono-routes / tests`, schemas in contracts, web feature mirroring the module), so extraction is re-homing, not redesign. The habits that must **not** migrate: `deps.ts` singletons, global `db` import, direct cross-module table reads.

---

## 6. Manifest & composition

Each module ships one manifest. Pure data in `contracts`, extended by `server` (routes/tables/jobs) and `headless`/`ui-web`/`ui-mobile` (nav/screens/locales).

```ts
defineModule({
  id: 'hr.employees',
  dependsOn: ['infra.tenant', 'suites.party', 'suites.hr.org-structure'],        // hard: composition fails without
  softDependsOn: [{ module: 'accounting.ledger',
                    degraded: 'posting intent stored, journal not posted' }],
  consumesPorts: ['accounting.post'],
  providesPorts: [],
  permissions: ['hr.employees.create', 'hr.employees.terminate'],
  entitlement: { key: 'hr.employees', limits: ['seats'], lapsedMode: 'read-only' },
  routes: [{ method: 'POST', path: '/api/hr/employees',
             permission: 'hr.employees.create' }],
  tables: ['hr_employees'],
  i18nNamespace: 'hr-employees',
  nav: [{ id: 'hr.employees', parent: 'hr', path: '/hr/employees' }],
  syncEntities: ['hr.employee'],
  events: ['hr.employee.created'],
  translatableFields: [/* ... */],
  scope: 'branch-optional',
  schemaVersion: 3,
})
```

**Prefix rule (new keys only):** every **new** key a module registers — permission, entitlement, route prefix, i18n namespace, nav id, sync entity, table, event, activity action, OpenAPI operationId — starts with its module prefix. Collisions then require duplicate module ids, which the registry rejects. Shared concepts are owned by exactly one module; others reference, never re-register. **Existing Books identifiers are exempt and preserved as-is:** permission, route, and OpenAPI operation identifiers are potentially external contracts and must not be renamed or prefixed solely to satisfy this convention. Any identifier change requires a documented compatibility and migration plan (§2 principle 9).

**One authoritative registration and composition model.** Module manifests declare module identity and ownership, capabilities, dependencies, schema ownership and schema dependencies, routes and API contributions, permissions, events and integration contracts, entitlements, navigation contributions, translations, and other required resources. Product registration declares installed modules, product-specific roles and policies, product plans and entitlement configuration, and product-specific composition and configuration. There are no competing registries for routes, modules, permissions, or navigation: every registry view is generated from the manifest + product registration model, never maintained as a second source of truth. This preserves D-0007's Books register-module pattern as the product-registration input, with the field mapping recorded in [D-0012](../decisions/D-0012-core-infra-suites-package-architecture.md) (reconciliation with existing decisions): manifests own module-provided capabilities, dependencies, routes, permissions, events, entitlement keys/limits, navigation, and i18n; product registration owns installed-module selection, roles/policies, plans, prices, and entitlement configuration. The existing route-registry work remains authoritative for routes; its generator is currently **plan/dry-run only** and this specification grants it no permission to write or mutate files without separate approval. Likewise, the App-Shell-first direction ([D-0009](../decisions/D-0009-production-sequencing-and-reviewer-seat.md)) stands, and issue #346 is not blanket approval for every proposed generator or implementation detail.

**Product composition** is one explicit list, the only selection point. Concrete examples for the two approved products:

```ts
// products/erp/composition.ts — ERP installs the business suites it needs
export const composition = defineComposition({
  infra: [authModule, tenantModule, entitlementsModule, auditModule, paymentsModule],
  suites: [
    partyModule, orgStructureModule, employeesModule, attendanceModule,
    inventoryItemModule, warehouseModule, salesModule, purchasingModule,
    accountingLedgerModule, /* …each admitted module, closure validated */
  ],
})

// products/workout/composition.ts — real second product (D-0001)
export const composition = defineComposition({
  infra: [authModule, tenantModule, entitlementsModule, auditModule],
  suites: [
    // none initially: no Party, HR, inventory, or accounting tables,
    // routes, nav, or copy exist in Workout. If Workout later needs
    // staff records, installing hr.employees pulls its declared
    // closure (party, org-structure) explicitly — or it does not ship.
  ],
})
```

Workout is the real second-product composition test: the architecture
must demonstrate reuse by independently composed products, not merely that
ERP can be divided into packages. Test fixtures alone do not prove
independent product composition. Gym/Retail compositions (§8) are
illustrations of future directions, not approved roots.

Codegen from `composition.ts` emits, per product, committed and CI-diff-checked:

- `packages/db/src/schema.ts` — re-exports only selected `./drizzle` schemas
- `packages/db/src/relations.ts` — stitched declared relations
- API route mounting + module-gate table
- permission/entitlement seed manifest
- web nav + i18n namespace registration
- sync entity registry
- OpenAPI document (generated api-client is per product: Workout's client has no ERP suite endpoints)
- `composition.lock.json` — `{moduleId, schemaVersion, schemaHash, manifestHash}` per module

A global registry of **all** modules in the repo (not just selected ones) is also generated, so two modules never co-installed still cannot claim the same table/permission/entity. Registry diff in a PR shows every new key.

**Validation** runs in CI and at boot, failing closed — never last-registration-wins: duplicate keys, missing `dependsOn` closure, route-prefix and param-vs-static collisions, guard referencing unregistered permission, nav parent missing, en/ar key parity, sync entity table ownership. Runtime introspection diffs actual Hono/OpenAPI routes against the manifest, so a lying manifest fails.

**Three-way graph check** (extends books' `module-deps.test.ts`, which already verifies declared graph = real import graph):

| Check | Rule |
|---|---|
| Manifest → `package.json` | Every declared module dep ⇒ dependency on that module's **contracts** only |
| Imports → manifest | Any cross-module import not declared fails; unused declared deps fail |
| Graph shape | Hard graph acyclic (topo-sort = migration order); soft edges only via port/event |
| Composition | Product contains server+ui for the full hard closure; graph snapshot committed, PR diff shows new edges |

---

## 7. Database & migrations

**Three dependency kinds.** Every dependency a module declares is one of:

1. **Schema dependency** — the module's table definitions reference
   another module's tables for relational integrity. Declared through
   canonical schema exports (`./drizzle`) only. It never permits importing
   repositories, services, server implementations, headless
   implementations, or UI code. Schema dependencies are included in the
   product's dependency closure and validated independently from runtime
   dependencies. Database integrity must not be sacrificed merely to
   preserve an overly restrictive dependency rule — nor may a schema
   import become a back door into another package's internals.
2. **Runtime dependency** — code the module executes against: contracts,
   ports, and injected implementations (§8). Runtime imports follow the
   layer matrix (§3); cross-module runtime access is contracts/ports only.
3. **Product composition dependency** — what a product installs: the
   installed-module list and its validated closure (§6). Composition
   decides presence; it does not create import rights beyond 1 and 2.

A product must not depend on another product's database or migration
history. Sharing schema definitions never implies sharing business data
or migration ownership between independent products. Each suite module
owns its canonical schema definitions; each consuming product owns its
actual database, migration history, connection, and migration execution —
the employee module has one schema definition composable into ERP's
database and, if a future product installs it, that product's database
independently. A schema change makes every consuming product's migration
obligation visible and verifiable. No shared business database between
products, no duplicated schema definitions, no suite-owned migration
journals. This extends the shared-schema principle of
[D-0006](../decisions/D-0006-shared-package-schema.md) from universal
packages to independently reusable business modules.

**Suite owns schema definitions. Product owns the executable migration history.** No executable SQL fragments ship from suites — fragments assume a starting state, collide on ordering/enums/FKs, and break the migration hash ledger. A suite declares schema, schema version, change class, backfills and manual steps; each product generates its own SQL from its composed schema.

| Artefact | Owner |
|---|---|
| Table/enum/index/RLS-policy definitions | Suite `server` package, `./drizzle` export |
| Which modules are installed | Product `composition.ts` |
| Schema barrel, relations, route mounting, nav/i18n, seed manifest | Generated from composition, committed, CI-checked |
| SQL migrations, journal, snapshots | Product `packages/db/drizzle/` only |
| Connection, `DATABASE_URL`, migration execution, ledger check | Product (`@avuny/db-tools/migration-ledger`) |
| Reference-data seeds, backfills | Suite exports idempotent functions; product schedules/runs them |

Schema-change propagation is automated, not wished away:

1. CI computes each suite's `schemaHash` from normalised definitions.
2. Hash changed but a consuming product's journal/lockfile didn't → CI fails naming the products that owe migrations.
3. `pnpm suites:generate --module hr.employees` builds affected packages, runs drizzle-kit generate in each consuming product, updates lockfiles. The PR includes generated migrations for **all** consuming products.
4. Generated SQL is reviewed like code (drizzle-kit rename detection is interactive and can misread rename as drop+add). A snapshot-diff classifier flags destructive operations (`DROP`, rename, `SET NOT NULL`, type narrowing) requiring an explicit change-class declaration.

Change discipline: manifest declares `changeClass: additive | expand | contract | breaking`. Contract steps ship in a later schema version after backfill completion is recorded (expand-contract, for deploy skew between product code and DB). Backfills are idempotent, batched, checkpointed jobs run post-migrate, not giant migration SQL. Removing a module from a product after data exists is a product decision with its own destructive migration; CI demands that decision explicitly.

**Seed and synchronization semantics preserve Books behaviour.** Seeds are
not a new generic synchronization strategy. The established Books
semantics are preserved exactly unless an explicit decision and migration
plan replaces them:

- System-role permission statements synchronize according to the existing
  authoritative definitions.
- Existing role records, including custom roles, are never deleted.
- Stale permission statements are removed according to existing Books
  behaviour, rather than silently changing to additive-only
  synchronization.
- Entitlement catalogue synchronization must not overwrite
  operator-managed display data.
- Starter plans remain insert-only.
- Navigation is derived from the authoritative product/module registration
  model (§6), never from a separately maintained list.

### Foreign keys — four tiers

1. **Intra-module:** real FKs, freely.
2. **To an infra kernel** (tenant/org/user): real FKs through the canonical `./drizzle` schema export — a declared schema dependency, granting no runtime import rights.
3. **To a declared required dependency** (always co-selected): real FKs through that module's canonical `./drizzle` export; lint permits exactly the declared schema edges. Attendance → employees and employees → party/org-structure are this case.
4. **To an optional module:** plain UUID column + index, no FK. Integrity via port validation on write + orphan-sweep job + manifest declaration. If integrity truly matters, the dependency is not optional — promote it to required, or re-home the entity to a module every consumer installs.

Relations follow the same rule. Optional cross-suite relations are not declared; repositories use explicit joins on own tables plus port lookups. Product-generated `relations.ts` stitches only declared required-dependency relations, avoiding circular schema imports.

### Tenant isolation

- Every tenant-owned table: `tenant_id NOT NULL`, composite unique `(tenant_id, id)`, composite FKs `(tenant_id, employee_id) → (tenant_id, id)` — cross-tenant reference impossible at DB level, not just app level. Declared **global reference data** is the explicit exception: existing Books records with `org_id = NULL` (for example unit) are not blindly forced to `tenant_id NOT NULL`. Global, tenant-owned, and branch-scoped data are distinguished per table in the manifest, including who can create, update, and consume each type (migration plan); final global reference-data ownership and synchronization rules are an open decision (§14).
- Table/enum/index names carry the module prefix (`hr_employees`) — Postgres names are schema-global.
- RLS policy from an infra template helper in the suite schema; product migration enables `FORCE ROW LEVEL SECURITY`. App connects as non-owner; only migrations/admin bypass.
- Repositories accept only a branded `TenantDb` handle from `withTenant(db, tenantId, fn)` (transaction + `SET LOCAL app.tenant_id`). No global `db` import in suite code. Unset GUC denies: fail closed.
- Manifest declares scope per table: `tenant`, `branch`, or `global` (reference data).

---

## 8. Cross-module interaction: ports, events, transactions

Decision rule, in order:

1. **Invariant must hold in the same instant** (no oversell, no double-post, sale+payment atomic) → **transactional command port**: injected by the product, receives caller's transaction context, idempotency key mandatory, failure rolls back caller.
2. **Answer needed now, read-only** → **query port** (types from provider's contracts): tax calculation, party validation, employee picker.
3. **Can lag seconds/minutes** → **contract event via outbox**: typed in provider's contracts, at-least-once, consumer idempotent, ordering per aggregate. Notifications, audit, dashboard projections, sync, search.
4. **Stable kernel entity** → FK to infra table (§7 tier 2).

Banned middle ground: events carrying instant invariants ("emit `StockDecrementRequested` and hope"); synchronous ports for things that can lag (welds availability together); optional-dependency runtime probing (`try { import() } catch {}` — soft deps are declared and bound by the product); no-op soft bindings that silently swallow (degraded path returns a typed status and persists an intent).

Suites consume infra through ports declared in `deps.ts`; composition fails typecheck/boot if a port is unbound:

```ts
interface SuiteServerDeps {
  scope: TenantScopePort         // actor -> RequestScope
  permissions: PermissionChecker // can(actor, key, resourceScope?) incl. row-level
  entitlements: EntitlementGate  // snapshot(tenantId): enabled, limits, tri-state
  audit: AuditLog                // record(actionKey, entityRef, diff)
  party: PartyDirectory
  attachments: AttachmentStore; jobs: JobQueue; messenger: Messenger
  clock: Clock; ids: IdGenerator
}
```

Route guard checks entitlement → permission; service re-checks permission + scope. UI hiding is cosmetic; server enforces.

### Accounting posting port (defusing the hub)

Accounting is depended on by 17 books modules because everyone posts journals. Invert it: nobody imports accounting; everyone consumes one port; the product binds the real implementation or a declared degraded one.

```ts
interface PostingPort {
  post(tx, intent: {
    tenantId; sourceModule; sourceId; idempotencyKey;
    date; currency;
    lines: { accountRole; debit; credit; partyId?; taxCode? }[]
  }): Promise<
    | { status: 'posted'; journalId }
    | { status: 'skipped_module_off' }
    | { status: 'period_closed' }>
  reverse(tx, journalId, reason): Promise<...>
  checkPeriod(tenantId, date): Promise<'open' | 'closed' | 'unknown'>
}
```

Callers name **account roles** (`sales_revenue`, `inventory_asset`), never account codes — chart-of-accounts mapping is accounting/product configuration. The caller always writes a **posting intent** row in its own transaction, even when skipped, so enabling accounting later backfills instead of losing history. ERP binds hard (period-closed blocks the invoice); Gym-lite binds soft (skipped + intent). Same suite code; product decides strictness. Accounting becomes a leaf depending on core/infra only.

### Inventory reservation port (POS)

```ts
interface InventoryPort {
  reserve(tx, { tenantId; warehouseId; sourceId; idempotencyKey;
                lines: { itemId; qty; batchId? }[]; ttlMinutes })
    : Promise<{ reservationId } | { status: 'insufficient'; shortages }>
  confirm(tx, reservationId): Promise<void>
  release(tx, reservationId): Promise<void>
  available(tenantId, itemId, warehouseId): Promise<Qty>
}
```

POS sale = sale document + reserve/confirm + payment + posting intent, one transaction in the Retail product DB, because oversell is an instant invariant. Valuation/costing is not in the critical path: stock-movement records quantity now; costing consumes events and values asynchronously (margins eventually consistent — priced, §14).

Transactions never cross products. Each product's atomic actions run in its own DB with its composed closure.

### Closures, honestly (future-direction illustrations, not approved roots)

- **Gym-like subset** (employees + attendance + light accounting): infra tenant/audit/entitlements + suites party + hr org-structure/employee/hr-security/attendance (+ leave only if wanted; leave hard-depends on attendance) + accounting ledger soft-bound ≈ **10 modules**.
- **Retail POS**: infra + inventory (item, item-category, unit, unit-collection, unit-conversion, warehouse, warehouse-location, stock-movement, batch) + sales chain (customer extension, payment-term, sales-order, sales-delivery, sales-invoice, customer-payment, pos-sale) + soft tax/accounting/costing ≈ **20 modules**. Books POS is a front-end on the sales document chain. Options: accept the ERP-subset closure (recommended), or build POS-lite as a new standalone suite duplicating the sales chain with permanent reconciliation. There is no third option where current POS is both standalone and integrated.
- **ERP**: all admitted modules; aggregators as product composition.

---

## 9. Entitlements & permissions

Selection is two layers: **package inclusion** = capability exists in this product; **entitlement switch** = this tenant may use it. Four distinct states, never conflated:

1. **Not installed:** routes absent (404), tables absent, nav/client absent.
2. **Installed, tenant not entitled:** routes present, `403 MODULE_NOT_ENABLED`, nav hidden/locked per product policy, data retained, jobs skip-and-record, sync refused, re-enable restores.
3. **Lapsed:** manifest `lapsedMode: deny | read-only | export-only`, enforced at the gate by **business effect**, not HTTP method — a `POST` that only reads or exports is not a write, and a `GET` that triggers a business effect is not a read. Jobs and sync, the usual bypass, are gated by the same classification.
4. **Entitled, user lacks permission:** `403` permission error; UI abilities tri-state (`allowed | denied | unknown`) so loading never flashes a locked or unlocked control.

Permission keys live in each suite's contracts; the checker is an infra port; suites never import role tables. Plan/feature seeding is generated from manifests, preserving Books seed semantics (§7). Server exposes `/meta/modules` (installed ids, versions, tenant entitlement state) so web/mobile render nav from truth.

### Payments, billing, and entitlements are three responsibilities

No universal billing engine represents every product's business model.
This supersedes D-0007's single universal `@avuny/billing` package
boundary; the reconciliation and what stands from D-0007 are recorded in
[D-0012](../decisions/D-0012-core-infra-suites-package-architecture.md).
The responsibilities are separated:

- **Payment infrastructure — Infra** (`infra/payments`): provider
  adapters, webhook verification, event normalization, idempotency and
  provider-operation handling, payment integration contracts.
- **Entitlements — Infra** (`infra/entitlements`): subscription
  access-state evaluation, feature and module access, usage limits and
  quotas, entitlement evaluation contracts.
- **Product-specific billing — business suites/modules**: ERP SaaS
  subscription invoicing; a future Gym membership renewal, freezing,
  cancellation, and proration; other product-specific billing rules.
  Billing rules that differ per product live with the product's suite,
  consuming payment infrastructure and entitlements through ports.

A provider payment operation cannot be made atomic with a local database
transaction. The design accounts for reservations, provider calls,
confirmation, idempotency, retries, and reconciliation as an explicit
state machine (reserve → provider operation → confirm/fail → reconcile),
never as "call provider inside the transaction and hope". Quota
enforcement is concurrency-safe and transactionally enforced where
required (consume/release inside the transaction that creates the counted
resource); a previously read usage snapshot alone never guarantees a
quota. Entitlement gates classify business effects, not HTTP methods
(above). Subscription lifecycle and entitlement policy details, and
payment-operation recovery and reconciliation policy, are open decisions
(§14).

---

## 10. Aggregators are product composition

Reports, dashboard, sync, data-exchange, self-service depend on everything by nature. They are not suites:

- **Contribution registry** (dashboard, sidebar, self-service, search): suites contribute widget/nav/section descriptors via manifest; product assembles only installed ones. Section hides when its owner module is off.
- **Query-port fan-out with unavailable state** (reports): report definitions live in the product; each source read through a narrow port; source absent ⇒ report marked unavailable with a clear refusal code.
- **Engine + registered handlers** (sync, data-exchange): engine is infra; suites register sync entities / import-export descriptors in their manifest; product registers installed suites only. Sync stops importing nine modules; modules register into sync.
- **Materialised read models** (dashboard aggregates): projections fed by outbox events, rebuildable, product-owned. Direct cross-suite SQL joins only in product db/read-model packages — never in a suite.

---

## 11. UI contract

Books web features are already ~80% shaped for reuse: thin route adapters passing callbacks, `*-api.ts` as the only file knowing the generated client, abilities as a pure function of a permission snapshot, copy isolated in hooks. The contract formalises that.

**Suite headless/ui-web/ui-mobile must not import:** router/`Link`/`useParams`/route tree; app shell, sidebar, selected-org/branch providers; global stores; concrete generated client, mutator or token storage (headless adapter only, host injects mutator); `window`/`localStorage`/env; toast singletons; another suite's internals; anything from `server/` or db; its own design primitives (depends on `@avuny/web-ui`/`mobile-ui`, inherits theming/RTL from `ui-tokens`, ships no colours).

**Suite ui-web/ui-mobile receive:** `scope {tenantId, branchId?}`; navigation callbacks (`onViewEmployee`, `onBack`, `onSuccess` — absent callback = not allowed; business-rule block = `disabled`, never silent hide); resolved abilities + entitlement tri-state; cross-module ports (department/branch/manager pickers, file upload, employee-picker for attendance); copy via namespace hook in the container, plain copy object into pure views; preformatted dates/numbers in view models.

**Where things live:** `headless/` = screen hooks returning view models (plain data + callbacks, icon ids not elements), `*-api.ts`, copy hooks, pure `lib/` with tests. `ui-web/` and `ui-mobile/` = screens (props in, callbacks out), domain components, form markup bound to headless form hooks. Host product = routes, providers, shell/nav composition, mutator + i18n registration, suite selection.

**Headless/API-client boundary.** Shared headless modules must not import
product-specific generated API clients. The dependency direction is:

- A shared headless module defines a **typed API interface (port)** for
  the operations it needs.
- Each product generates its API client from its own composed OpenAPI
  specification.
- Product composition injects an **adapter** implementing the module's
  API interface over that product's generated client.
- `@avuny/api-client` remains independent client infrastructure (mutator,
  error parsing, list-state logic); neither headless modules nor products
  fork it.

Worked example — `hr.employees` headless defines the port; ERP and a
second product each adapt their own generated client to it:

```ts
// packages/suites/hr/employees/headless/src/employees-api.ts (port)
export interface EmployeesApi {
  list(scope: Scope, query: ListQuery): Promise<Page<EmployeeSummary>>
  get(scope: Scope, id: string): Promise<EmployeeDetail>
  terminate(scope: Scope, id: string, input: TerminateInput): Promise<void>
}

// products/erp/web/src/composition/employees-api-adapter.ts (adapter)
// erpClient is generated from ERP's composed OpenAPI; a product whose
// composition omits hr.employees generates no such operations and
// injects no adapter — the headless package is simply not installed.
export const employeesApi: EmployeesApi = {
  list: (scope, query) => erpClient.hrEmployeesList({ scope, ...query }),
  get: (scope, id) => erpClient.hrEmployeesGet({ scope, id }),
  terminate: (scope, id, input) =>
    erpClient.hrEmployeesTerminate({ scope, id, body: input }),
}
```

This keeps shared headless code reusable across products with different
API compositions, without a dependency on one product's generated client.
Explicit data ports remain the mechanism for cross-module needs; the
module's own CRUD goes through its API port.

### Variation without flag matrices

Allowed variation (exhaustive): copy/label overrides via i18n namespace; **capability set** supplied by host (field descriptors declare `capability?: 'departments' | 'national-id'`; host supplies capabilities, not per-field booleans); optional ports (absent port = absent feature, no dead UI); resolved abilities/entitlement; scope, callbacks, option sources, formatters.

Banned (lint-enforced): product/tenant identity checks (`isGym`, `product === 'retail'`); boolean-prop proliferation (>5 `show*/hide*/enable*` props on a screen fails lint); config changing lifecycle transitions, permission logic, or money/tax rules; untyped config (module config is a versioned zod schema in contracts, validated at boot).

Budgets: ≤8 config keys, ≤5 optional ports, ≤3 variant axes per screen. Exceeding a budget triggers a **split** — host reuses headless + components and owns its screen, or the differing behaviour becomes its own module composed beside it (e.g. `hr/certifications` for trainer licence expiry) — never another flag. If a host needs different lifecycle/transitions, it reuses components/headless, not the whole screen.

Proof: composition snapshot tests per host — ERP-full and Workout-minimal (or subset-fixture) render + form-submit from the same package.

### i18n & translations

Contracts carry stable keys/codes only, never catalogues. Server error catalogues ship in suite `server` (`./intl`); UI copy ships once in suite `headless` (`locales/{en,ar}`), shared by ui-web and ui-mobile. Product registers catalogues for installed suites only — Workout never bundles ERP suite copy, so "optional" stays true at bundle level. Generated registry enforces en/ar key parity per namespace; CI fails on missing keys. (Narrow amendment to the former rule that catalogues live in product intl, enacted in this PR per Khaled's module-owned-catalogues request on PR #426: `.agents/rules/30-boundaries.md` and `docs/frontend-standards.md` row 9 are amended in the same change, and D-0012 records the D-0004 catalogue-home supersession. Product-owned catalogues for optional suites would reintroduce drift and bundle bloat.)

Translatable entity fields are manifest declarations feeding an infra resolver/storage, following books `dev`'s fields-only translations registry. Suites register fields; never ad-hoc `*_ar` columns.

---

## 12. Admission & extraction tiers

Current platform rules say domain code starts product-specific and promotes only at second real need. Suites amend that rule explicitly rather than violating it silently:

> **Suite admission.** A business module may be born shared, in `packages/suites/<suite>/<module>/{contracts,server,headless,ui-web,ui-mobile}`, only when admitted by owner ruling naming the suite, the first consuming product, and the migration source or expected second consumer — or when a second real need exists. Admission of a suite admits no module by itself; each module is admitted individually and must ship a manifest, declared ports, and a passing subset-composition fixture. Suite UI is domain feature code depending on `@avuny/web-ui`/`mobile-ui`; it is not a third design-system package and owns no primitives. Suite APIs are provisional until a second product consumes them. Aggregators are product composition, not suites, unless separately ruled.

Extraction tiers, chosen at admission — not every module gets three packages:

| Tier | Packages | When |
|---|---|---|
| 0 | none — stays in books / product | No named consumer; aggregator |
| 1 | `contracts` only | Another product needs types/permissions/events, not behaviour |
| 2 | `contracts` + `server` | API reuse, no shared screens (tax engine, costing) |
| 3 | `contracts` + `server` + `headless` + `ui-web` (+ `ui-mobile` on mobile trigger) | Shared screens actually reused (employees, attendance) |

Admission record (one page, in the module folder): named consumer product(s); second consumer or owner ruling; dependency closure count from books' declared graph; tables/routes/screens counts; tier; exit criteria; rollback class (reverse-sync feasible, or forward-fix-only **only with explicit `khni` approval before the affected cutover** — never a default). No admission record → no extraction.

Caps that keep the structure honest:

- **WIP limit: max 2 modules in flight** (extraction started, not yet cut over).
- **No pre-created empty suite folders.** `suites/hr/` appears with its first admitted module.
- **90-day zero-consumer sunset:** a suite package with zero product consumers 90 days after merge is deleted or demoted to a product package. Checked by script, reported monthly.

---

## 13. Enforcement & generator

Folders are documentation; metadata is law. Enforcement machinery in this
section is **introduced incrementally when justified by the pilots**
(§2 principle 10), not built up front for hypothetical requirements. No
generator writes or mutates repository files without approval: the
existing route-registry generator stays plan/dry-run only (§6), and any
suite/composition generator's write mode requires its own approval naming
the files it may touch.

Every `package.json` carries:

```json
"avuny": { "layer": "suite", "suite": "hr", "module": "employees",
           "kind": "server", "runtime": "server", "templateVersion": 1 }
```

`lint-config` reads workspace metadata, builds the package graph, and **generates** boundary presets from the allowed-arrows matrix (§3). No hand-maintained import lists; dynamic-import bans carry over. CI graph test asserts: folder matches declared layer, `package.json` deps ⊆ allowed matrix, no cycles, contracts depend only on zod/core, `sideEffects: false` where claimed.

**Bundle-isolation fixtures** prove optional means optional: importing suite `ui-web`/`ui-mobile`/`contracts`/headless pulls no drizzle/pg/hono; importing `server` pulls no React; a subset composition (Workout, or a Gym-like fixture) contains no POS routes, tables, or copy. Asserted over built graphs (esbuild/Vite/Metro metafiles) in CI.

**Fixture compositions** are generated fresh in CI (no committed fixture journals): `infra-only`, `erp-all`, `workout-minimal`, plus future-direction fixtures (`gym-subset`, `retail-pos`) only when those directions are approved, plus **each module alone with its required closure** — the hidden-dependency detector. Each: generate schema barrel → drizzle-kit generate → apply to fresh Postgres → seeds → boot API → smoke every manifest route → tenant-leak probe per route → entitlement-off probe. Real products additionally prove history: committed journal from empty, and upgrade from previous release. Affected-only selection via Turbo; full matrix nightly.

**Generator:** `pnpm turbo gen suite-module`, fully non-interactive for agents:

```bash
pnpm turbo gen suite-module -- --suite hr --module employees \
  --tier 3 --source-repo avuny/books --source-sha 22f11d8fa1eb \
  --source-path apps/server/src/api/modules/employee \
  --depends-on infra.tenant,suites.party,suites.hr.org-structure --consumer erp
```

Validates before writing: kebab-case names, not reserved, target absent, admission record present, every dependency exists or is admitted, tier ∈ {1,2,3}. Stamps module README + ADMISSION.md, one CODEOWNERS line for the module root, and per package: `package.json` (name `@avuny/<suite>-<module>-<kind>`, private, `0.0.0`, `workspace:*`/`catalog:` deps, layer metadata), tsconfigs extending `@avuny/tsconfig` by name, eslint config with kind preset at correct relative depth, five-line AGENTS.md, kind-specific stubs (contracts schemas/permissions/errors/events + parity test; server manifest/deps/service/repository/rules/routes/`db/schema.ts`/seed/testing + tenant-leak and entitlement-denied test skeletons; headless + ui-web (+ui-mobile) stubs and locales + view-model, render and bundle-isolation tests).

Generator guarantees, covered by its own tests: freshly generated tier-3 module passes build/typecheck/lint/test/boundaries with **zero manual edits**; re-run on existing module refuses; `--check` mode diffs skeleton files against every suite package and reports template drift (blocking on boundary-relevant drift); `--upgrade` codemod propagates skeleton changes; generated diff touches only the module folder, CODEOWNERS, and lockfile.

Versioning: internal packages stay `private`, `0.0.0`, `workspace:*`. Compatibility is enforced by snapshot CI + composition fixtures + same-PR consumer updates — stronger than semver inside one repo. Versioned instead: product version, per-product migration ledger, manifest/config schema version, snapshot hash. Per-package semver only on trigger: external consumer, a product pinned across releases, independent cadence demanded by a real deployment, or external publishing. Then Changesets, `contracts` published first.

---

## 14. Residual costs (priced, not promised away)

1. **Transactional coupling.** Suites share one DB/transaction boundary per product. Splitting into services later re-opens every invariant as a saga. Suites are modules, not microservices.
2. **Optional accounting = incomplete ledger by design.** Posting intents + backfill mitigate; period-close/audit semantics still differ between hard- and soft-bound products.
3. **Inventory valuation** is cross-document and retroactive; async costing means margins are eventually consistent.
4. **Web/mobile markup, interaction and accessibility written twice;** only headless is shared.
5. **Overlap period:** two systems, freeze friction, divergence bookkeeping — bounded by WIP limit and freeze clock.
6. **Per-product artefacts multiply:** OpenAPI, generated client, migration journal, i18n registration per composition. Fixture CI makes this visible; it does not make it free. A suite schema change owes a generated migration in each consuming product — automated and CI-visible, not zero.
7. **Lockstep versioning:** breaking change breaks all consumers in one PR (all-consumer CI cost; no drift).
8. **Optional references have no DB-level FK integrity** — chosen per edge (§7).
9. **Config complexity moves** into capabilities/ports/manifests — smaller and typed, but each module's variation surface still needs design.
10. **Party/identity semantics:** canonical Party solves the shared identity, not the business rules of one human as employee + customer + supplier. Tax jurisdiction logic concentrates in the tax suite; every document module feels its changes.

### Unresolved decisions (not approved architecture)

The following are open. They must not be silently decided by
implementation, and nothing above presents them as approved. Each is
resolved through a focused decision when the relevant design is ready,
rather than blocking the architecture direction itself:

| Open decision | Owner / approval point |
|---|---|
| Exact branch membership and branch-level authorization policy | `khni` focused decision when Organizational Structure design is ready |
| Final Party extraction scope and Books migration details | Books Party audit first, then `khni` |
| Final global reference-data ownership and synchronization rules | Unit pilot design, then `khni` |
| Exact RLS driver integration and G0 verification | G0 gate evidence, then `khni` ruling before tenant implementation |
| Subscription lifecycle and entitlement policy details | Entitlements design, then `khni` |
| Audit retention and privacy requirements | Audit design, then `khni` |
| Pilot timebox, reviewers, and stop criteria | Coordinator routing + `khni` approval before pilot start |
| Payment-operation recovery and reconciliation policy | Payment-infra design, then `khni` |
| Approval of any forward-fix-only migration | `khni`, explicitly, before the affected cutover |

---

## 15. Anti-patterns (banned by lint/CI, not convention)

1. Server→server imports or package deps; cross-suite table reads. Ports or nothing.
2. Cross-suite FKs outside infra kernel / declared required dependency.
3. Events carrying instant invariants (stock, money, posting) without reservation/intent state machine.
4. Hardcoded account codes, tax rates, permission strings in suites — roles/keys via contracts, mapping via product config.
5. No-op soft bindings that silently swallow; degraded path must return typed status + persist intent.
6. Manifest-free registration: filesystem auto-discovery, hand-edited global registries, centrally maintained sidebar/permission lists.
7. Aggregator logic inside a suite; suite code that knows its host product (`if product === 'gym'`).
8. Optional-dependency runtime probing (`try { import() } catch {}`).
9. Shared business "utils" between suites, or business nouns in core — it belongs in a named suite's contracts or infra with an owner.
10. Declaring a soft dependency to dodge a hard one: if degraded mode is untested in a fixture composition, it is hard.
11. Suite packages owning a DB connection, migration journal, or `DATABASE_URL`; global `db` imports; `deps.ts` singletons.
12. Executable SQL migration fragments shipped from suites.
13. Empty pre-created suite folders; modules extracted without admission record or named consumer.
