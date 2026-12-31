# @avuny/tenant — Specification

Status: draft for Gate G0 — NOT approved. Owner decision 8
by `khni` (https://github.com/avuny/platform/issues/420#issuecomment-8253385924)
approves ONLY the one-package boundary: one `@avuny/tenant`
with clearly separated internal domains/exports (tenancy,
organizations, membership, invitations, roles, permissions,
tenant administration/configuration contracts), the D-0007
amendment replacing `@avuny/tenancy` + `@avuny/rbac`, and
reconciling #56/#57. It does NOT approve this SPEC as a
whole and does NOT authorise production code: no production
implementation code until the complete Gate G0 SPEC has
been reviewed and approved. Every other §14 decision stays
explicitly unresolved (§14.2–§14.15, each with question,
alternatives, consequences, recommendation, migration
implications and dependencies); the body below states the
recommended design for those items, not approved law.
Docs-only. This package is the base template for
all reusable SaaS packages in avuny/platform, modelled on
`@avuny/auth`: logic maintained once for every product,
data declared per product and configured from its admin app.

Words MUST, MUST NOT, SHOULD and MAY are normative for the
proposed design; they bind implementation only after Gate
G0 approval, except the §14.1 package boundary, which is
approved. Decisions are recorded in §14. Requirement
ids `TN-xxx-n` are stable: cite them in PRs and tests,
never renumber, retire by marking superseded.

Evidence base: avuny/books at `a5915c8fb` (organization
module ~2,900 LOC, role ~4,600, organization-user ~3,268,
organization-invitation ~2,307, contracts registry ~1,592
LOC over ~90 modules) and platform `@avuny/auth` as the
shape template. D-0005 books-first and D-0007 SaaS kernels
bind this spec; where it diverges, the divergence is named.
Owner decision 8 (`khni`, https://github.com/avuny/platform/issues/420#issuecomment-8253385924)
supersedes D-0007's package split (one `@avuny/tenant`,
§14.1); the D-0007 amendment text lands in this PR. Two
named proposed improvements over books remain §14 items
awaiting Gate G0: mandatory Row Level Security (§6.6,
§14.3) and optional branches (§6.5, §14.9).

## 1. Purpose and scaffolding outcome

TN-PUR-1: `@avuny/tenant` MUST provide every Avuny SaaS
product the same tenant base: organization/tenant,
membership, invitation, ownership transfer, org status
gates, tenant context, and role-based permissions
evaluated over a product-owned module/permission registry,
in one package with clearly separated internal domains
and exports — tenancy, organizations, membership,
invitations, roles, permissions, and tenant-related
administration/configuration contracts (§14.1). Tenancy
and RBAC remain distinct architectural domains inside the
package; neither domain imports the other's internals
except through the named contracts (membership ↔ role
assignment, resolver reads membership + assignments).
Optional branches (§6.5) and organization-scoped users
(§6.2) are part of the base; Row Level Security (§6.6) is
mandatory, not an optional hardening layer.

TN-PUR-2: The outcome is scaffolding speed. A new product
MUST reach "users sign up, create an organization, invite
members, assign roles, and every route is permission-gated"
by declaring data (one register module, system-role seeds,
composition-root wiring — §12), not by writing tenant or
RBAC logic. Optional modules (branches) are enabled by
declaration; a product that does not enable them pays no
schema, route, or registry cost (TN-BRN-1). Target: under one day of wiring for a product
that already has auth and a composition root.

TN-PUR-3: The logic is identical for all consumers; what
differs is data. Modules, actions, system roles, features,
limits and plan presentation are product data (§5, §11).
This package MUST NOT hardcode any product module, role,
plan, limit, or vocabulary.

TN-PUR-4: The shape MUST follow `@avuny/auth`: factory
service `createTenantService(deps)`, no classes, no DI
container; ports with an explicit atomicity contract;
exports `.`, `./contracts`, `./drizzle`, `./hono`,
`./testing` (D-0003 dist exports), with `./contracts`
grouped by internal domain (organizations, membership,
invitations, roles, permissions, admin/configuration) so
consumers import a domain contract, never package
internals; errors as codes plus
message keys, never translations; `Result` ok/fail from
`@avuny/utils`; the package reads no env and no secrets.

## 2. Scope and non-scope

In scope: registry contract and derivation incl.
`access:mode` (§5), data model incl. optional branches,
organization-scoped users and mandatory RLS (§6), service
surface (§7), ports incl. geo reference data (§8), route
factory and middleware (§9), errors (§10), admin
configuration contract (§11), scaffolding checklist (§12),
conformance (§13). One package: tenancy and RBAC are
subdomains/exports of `@avuny/tenant`, not separate
packages (§14.1, superseding D-0007's split).

Registry vs entitlements boundary (TN-REG-9, §5):
the product register module declares once; this package
derives permission catalog, actions, `access:mode` and
system-role seeds; `@avuny/entitlements` derives
features, limits and plans from the same declaration and
is consumed here only through its port (TN-PRT-4).
Billing stays separate. Shared declaration never means
shared tables or shared evaluation.

Registry vs entitlements boundary (TN-REG-9, §5):
the product register module declares once; this package
derives permission catalog, actions, `access:mode` and
system-role seeds; `@avuny/entitlements` derives
features, limits and plans from the same declaration and
is consumed here only through its port (TN-PRT-4).
Billing stays separate. Shared declaration never means
shared tables or shared evaluation.

Out of scope, owned elsewhere:

- Identity, credentials, sessions: `@avuny/auth`. This
  package consumes `identityId` and, for organization-
  scoped users (§6.2), asks auth through its port to create
  a bound identity; it never owns credentials (TN-PRT-2).
- Plans, subscriptions, quotas enforcement mechanics:
  `@avuny/entitlements`. This package asks through a port
  (§8) and never prices or bills.
- Product domain modules (party, item, workout, …): the
  product. They register in the registry; they are not here.
- Workspace/space layers below the tenant: product tables
  referencing the tenant. **Branches are the exception**:
  an optional module inside this package (§6.5, proposed §14.9) —
  enabled per product, ignored otherwise.
- Geo, currency, timezone and tax reference data: a
  separate package (`@avuny/geo` proposed, §14.10/13).
  Tenant MAY use it through a port/reference (TN-PRT-6);
  it MUST NOT own or copy that data.
- POS PIN / device access (§14.11) and org-structure trees
  / departments (§14.12), HR records: product concerns,
  out of this package. Optional branches (§6.5) are not
  org-structure; they are the one proposed exception (§14.9).
- Admin app UI itself: each product's admin surface. This
  package defines what it may edit (§11), not its screens.
- Migrations: the product owns its database and migration
  history; this package defines table definitions only
  (D-0006). A table change obliges a migration in every
  consumer, named per PR.

## 3. Terminology

- **Tenant**: the isolation boundary. Every tenant-owned
  row, query, permission check and audit entry belongs to
  exactly one tenant. There is no tenant-less mode; a
  single-user product uses one tenant per account.
- **Organization**: the tenant record. "Organization" is
  the model name; display vocabulary per product
  (organization / gym / space / workspace) is data
  (§14 decision 2), never a schema fork.
- **Membership**: the join between an identity and an
  organization, carrying type, status and role assignments.
  Ownership is a membership fact, never a column on the
  organization (TN-DAT-3).
- **Registry**: the product's single register module
  declaring modules, actions, events, features, limits,
  product-modules and system roles (§5). The centre of the
  design, per D-0007 and books contracts.
- **Statement**: one ALLOW or DENY grant in a role:
  action pattern, optional resource scope (§7.4).
- **System role**: a code-defined role seeded into every
  organization, exact-synced at deploy (§7.5); definition
  immutable except by code seed (D-0010, §11). Custom
  roles are admin-created data, entitlement-gated (§11).
- **Branch**: an optional sub-unit of an organization
  (§6.5). A product enables branches by declaration or
  ignores them entirely; there is no half-enabled state.
- **Organization-scoped user**: an identity created for
  one specific organization only (§6.2), signing in with a
  per-organization username. It is not a general account.
- **RLS**: Row Level Security — Postgres policies on
  tenant tables keyed by transaction-local organization
  context (§6.6). Mandatory in every consumer database.

## 4. Ownership split

| Concern | Package owns | Product owns | Admin-configured data |
|---|---|---|---|
| Tenant/org logic, status gates | ✓ | | |
| Membership, invitation, ownership | ✓ | | |
| Permission evaluator, resolver, middleware | ✓ | | |
| Registry derivation (catalog, events, sidebar) | ✓ | | |
| Table definitions (`./drizzle`) | ✓ | migrations, DB, pool | |
| Module/action/event declarations | core modules only | ✓ register module | |
| System role definitions | seed-sync machinery | ✓ seed data (bucket 1) | override layer only (§11) |
| Custom roles, assignments | machinery + guards | | ✓ per organization |
| Plans, features, limits | port only | catalog seed | ✓ plans/entitlements |
| Seed defaults on org creation | transaction + hook | ✓ `seedDefaults` data | |
| Email/SMS delivery | port only | ✓ adapter + templates | |
| Vocabulary, labels | message keys | ✓ translations | display names |
| Branches (optional module) | logic + tables + routes | enable/disable declaration | branch records |
| Geo/currency/timezone data | port/reference only | `@avuny/geo` package | reference rows |
| RLS policies + tx context | policy definitions + context contract | DB role/migration applying them | |
| Audit | sink port + event shapes | ✓ storage/retention | |
| Composition root, env, secrets | never | ✓ | |

TN-OWN-1: Anything in the admin column MUST be changeable
without a code deploy of this package, and MUST fall back
to the shipped code default when absent or invalid (§11).

## 5. Registry contract

TN-REG-1: Each product MUST declare exactly one register
module in its contracts home. It declares: modules (key,
product grouping, actions, sidebar placement, scopable
flag), actions (permission facet and event facet),
features, limits, product-modules (commercial units with
`dependsOn`, cycle-checked — books proves 22), and system
roles. One declaration, everything else derived.

TN-REG-2: The package MUST ship core modules for
`organization`, `role`, `membership` and `invitation` with
their actions, so a new product gets tenant administration
permissions without declaring them. Product modules extend,
never redefine, core keys.

TN-REG-3: Derived artefacts MUST be computed from the
registry and never maintained twice: the permission
catalog with typed `PermissionKey`, audit event catalog,
sidebar/navigation tree, entitlement feature/limit catalog
shape, and admin presentation of plan grants. Books proves
this derivation over ~90 modules; entitlements register is
the platform precedent.

TN-REG-4: Registry keys are stored as plain text columns
typed from the registry. Adding a module, action or
feature MUST NOT require a database migration; the deploy
seed (§7.5) makes the DB match the file.

TN-REG-5: Registry labels are message keys, never inline
locales. The registry MUST validate at startup/seed time:
duplicate keys, unknown `dependsOn`, cycles, actions
without facets, and system roles referencing unknown
permission keys are hard errors before any write.

TN-REG-6: An action declares its facets once: the
permission it requires and the audit event it emits.
Routes and services MUST reference the action, not restate
permission strings, so catalog, checks and audit cannot
drift apart.

TN-REG-7: `access:mode` is part of the generic registry
(§14.7, as books proves): a virtual scopable resource
whose statements grant access to a product-declared mode
(destination set) by mode id in `resource_id`. Modes are
product data declared in the register module; the
evaluator, catalog derivation and validation of unknown
mode ids against the organization's mode catalog are
package logic. A product with no modes declares none and
the resource derives empty.

TN-REG-8: The package MUST ship a `branch` core module
whose actions/permissions derive only when the product
enables branches (§6.5). Disabled means: no branch
permissions in the catalog, no branch routes mounted, no
branch tables required by the product's migrations.

TN-REG-9: Registry/entitlements boundary. One product
register module is the single declaration (TN-REG-1), but
derivation ownership is split and must not blur:
`@avuny/tenant` derives and owns the permission catalog,
typed `PermissionKey`, action facets, `access:mode`
resources, system-role definitions/seeds and their
exact-sync; `@avuny/entitlements` derives and owns
features, limits, product-module commercial grants and
plans, and answers `hasFeature`/`checkLimit` (TN-PRT-4).
Tenant MUST NOT read entitlements tables, price, or
decide plan grants; entitlements MUST NOT evaluate
permissions or read role/assignment tables. A feature key
referenced by tenant (e.g. `feature.custom_roles`) is
declared in the register module and granted by
entitlements — declaration in one place, grant decision
in entitlements, enforcement question asked through the
port. Absence of the port is explicit unlimited
(TN-PRT-4), never a silent grant. Audit event catalog
derivation stays with the action facet (TN-REG-6);
entitlement state changes emit entitlements' own events.

TN-REG-9: Registry/entitlements boundary. One product
register module is the single declaration (TN-REG-1), but
derivation ownership is split and must not blur:
`@avuny/tenant` derives and owns the permission catalog,
typed `PermissionKey`, action facets, `access:mode`
resources, system-role definitions/seeds and their
exact-sync; `@avuny/entitlements` derives and owns
features, limits, product-module commercial grants and
plans, and answers `hasFeature`/`checkLimit` (TN-PRT-4).
Tenant MUST NOT read entitlements tables, price, or
decide plan grants; entitlements MUST NOT evaluate
permissions or read role/assignment tables. A feature key
referenced by tenant (e.g. `feature.custom_roles`) is
declared in the register module and granted by
entitlements — declaration in one place, grant decision
in entitlements, enforcement question asked through the
port. Absence of the port is explicit unlimited
(TN-PRT-4), never a silent grant. Audit event catalog
derivation stays with the action facet (TN-REG-6);
entitlement state changes emit entitlements' own events.

## 6. Data model

Table prefix: `tenant_` (proposed §14.8, as auth uses
`auth_`). All ids UUIDv7, timestamps UTC, soft-removal
over deletion where stated. Every tenant-owned table
carries `organization_id` (system-role rows excepted by
the NULL rule, TN-DAT-7) and MUST be covered by RLS
policies (§6.6).

### 6.1 `tenant_organizations`

`id`, `code` (unique, immutable, reserved-code list is
product seed data), `name`, `status`
(`active|suspended|closed`), `locale`/`timezone` defaults
(product seed), `created_at`, `updated_at`, `closed_at`.

TN-DAT-1: `code` MUST be unique platform-wide per product
database, immutable after creation, and rejected if
reserved. `code` IS the tenant subdomain / URL slug
platform-wide (§14.6): routing, links and invitation
acceptance resolve the organization by `code`, and a
closed organization's code stays reserved — never reused,
so a new tenant cannot impersonate a closed one. Reserved
codes (www, api, admin, app, …) are product seed data
validated at creation.

TN-DAT-2: Status gates MUST be enforced in the service
layer on every tenant-scoped operation: `suspended` blocks
writes and member access per policy, `closed` blocks all
access except owner export/closure flows the product
declares. No route may bypass the gate by querying tables
directly.

### 6.2 `tenant_memberships`

`id`, `organization_id` FK, `identity_id` (auth identity,
no FK across package boundary — product may add one),
`type` (`owner|managed|portal`, proposed §14.4 — generic
SaaS types; a product MAY use only `owner`+`managed`),
`username` (unique per organization when present, §14.5),
`branch_id` FK nullable (only when branches enabled,
§6.5), `status` (`active|removed`), `created_at`,
`removed_at`, `removed_by`.

TN-DAT-3: There is no `owner_id` on the organization.
Ownership is a membership of type `owner`, and exactly
one ACTIVE owner per organization is a database
invariant, both halves named (a partial unique index
alone guarantees only at-most-one):
(a) At most one: partial unique index on
`tenant_memberships (organization_id) WHERE type='owner'
AND status='active'`.
(b) At least one: a DEFERRABLE INITIALLY DEFERRED
constraint trigger, shipped with `./drizzle` beside the
tables (D-0006) and applied by the product migration,
firing on insert/update/delete of `tenant_memberships`
and insert of `tenant_organizations`; at commit it counts
active owners for every affected organization (old and
new `organization_id`) and raises unless the count is
exactly 1. Deferral is what lets org creation insert the
organization before its owner membership in one
transaction (TN-SVC-1) and transfer demote+promote in
one transaction, while a commit that would leave zero
(or, if the index were dropped, two) owners rolls back.
This holds for suspended and closed organizations too:
closure never orphans an organization.
(c) Serialization: create, transfer, remove and demote
MUST first take the organization row `FOR UPDATE` (or an
equivalent transaction-scoped advisory lock keyed by
organization id) inside the transaction, so concurrent
transfers/removals for one organization serialize instead
of interleaving into a zero/two-owner race; the deferred
trigger is the backstop, the lock keeps the failure a
clean named error (`tenant.last_owner`, TN-SVC-2) rather
than a commit-time abort in the normal path.
Direct-SQL demotion, removal or deletion of the sole
owner, and committing an organization with no owner,
MUST fail at the database level (§13 proof). A database
superuser bypassing triggers is out of scope and never
claimed as proven.

TN-DAT-4: Memberships are removed, never deleted, so audit
and historical attribution survive. A removed membership
MUST fail every permission resolution immediately
(TN-SEC-3), cache notwithstanding.

TN-DAT-8: Organization-scoped users (§14.5, stronger than
a username column): an organization admin MAY create a
specific user for that organization only. The binding has
exactly ONE home, decided here so schema work cannot
drift: the auth identity. `@avuny/auth` owns an immutable
`scoped_organization_id` on the identity (NULL = general
account; non-NULL = bound to that one organization for
life unless converted below). The tenant membership
records the lifecycle (username, type, status, roles);
it MUST NOT carry a second, competing binding flag. If
auth cannot yet store/ enforce that column, that auth
contract change is a named Gate G1 dependency, not a
reason to move the binding into tenant tables.
Rules: a scoped identity MUST NOT join, be invited to,
create, or own another (or any) organization; it has
exactly one membership, in its bound organization
(unique active `(organization_id, identity_id)` on
memberships, and the service rejects a second membership
for a scoped identity anywhere). Sign-in resolves org
`code` + per-organization `username` to the membership,
then auth verifies the credential AND
`scoped_organization_id` equals that organization;
general sign-in paths (global email/phone/username) MUST
reject scoped identities, and org-scoped sign-in MUST
reject general identities presenting another org's
username. Neither layer alone is trusted (TN-SEC-8):
tenant checks the binding before creating/accepting any
membership, auth checks it before issuing any session.
Creation atomicity: the identity port (TN-PRT-2) either
participates in the product transaction (same database)
or is idempotent on a caller-supplied key (the
pre-generated membership id) with a compensating
disable: if membership creation fails after identity
creation, the orphan identity is disabled and a retry
with the same key returns the same identity, never a
second scoped account. Removal fails closed: disable
sign-in and revoke sessions auth-side first (or in the
same transaction where tx participation exists), then
remove the membership; a retry is idempotent and sign-in
is already blocked. Conversion to a general account is
an explicit, audited, separately permission-gated flow:
attach and verify a general identifier first, then auth
clears `scoped_organization_id` in its own transaction;
the membership and its per-org username survive
conversion, and conversion is never a side effect of
invitation, password reset, or identifier addition. A
general identity MAY also hold a per-org username on its
membership without being scoped. Username uniqueness is
per organization among live memberships; a removed
membership's username MUST NOT be reused while audit
attribution would be ambiguous — product policy declares
the reuse window, default never.

### 6.3 `tenant_invitations`

`id`, `organization_id` FK, `identifier_type`
(`email|phone|username`, general identifier as books,
§14.14) + `identifier`, `role_id`
FK (required — an invitation always lands in a role),
`type`, `token_hash` (never the raw token), `expires_at`
(default 7 days, product-configurable), `status`
(`pending|accepted|revoked|expired`), `invited_by`,
`accepted_by`, timestamps.

TN-DAT-5: Invitation tokens MUST be stored hashed,
single-use, and expiry-checked at acceptance. Acceptance
creates the membership and role assignment in one
transaction with the invitation state change. The backend
identifier is generic from day one (email, phone,
username); which identifier types a frontend accepts is
product UI policy — email-only first (§14.14) — and MUST
NOT narrow the contract or schema.

### 6.4 `tenant_roles`, `tenant_role_statements`, `tenant_role_assignments`

`tenant_roles`: `id`, `organization_id` FK **NULL =
system role** (one row set shared by all organizations,
seed-synced), `key` (system roles; unique when present),
`name`, `description`, `is_system`, timestamps.
`tenant_role_statements`: `id`, `role_id` FK, `effect`
(`allow|deny`), `action` text typed from the registry
(wildcards allowed, §7.4), `resource_id` nullable scope.
`tenant_role_assignments`: `organization_id` (NOT NULL,
denormalized on purpose), `membership_id`, `role_id`,
timestamps, `assigned_by`. `tenant_memberships` carries
`UNIQUE (organization_id, id)`; `tenant_roles` carries
`UNIQUE (organization_id, id)` plus
`CHECK (is_system = (organization_id IS NULL))`.

TN-DAT-6: Cross-organization role assignment MUST be
impossible at the database level, not only in service
code. This is the IDOR backstop (TN-SEC-2). Exact
mechanism, because system roles (`organization_id IS
NULL`) cannot be expressed by a plain composite FK:
(a) Composite FK `(organization_id, membership_id)` →
`tenant_memberships (organization_id, id)` pins the
assignment to the membership's organization.
(b) Plain FK `role_id` → `tenant_roles (id)`, plus a
BEFORE INSERT OR UPDATE constraint trigger (shipped
with `./drizzle`, applied by the product migration)
that locks the role row `FOR SHARE` and raises unless
`role.organization_id IS NULL` (system role, assignable
in any organization) OR `role.organization_id =
assignment.organization_id` (custom role, same
organization only). The same trigger shape guards
`tenant_invitations.role_id` against the invitation's
organization.
(c) Immutability closes the race the trigger alone
would leave: `tenant_roles.organization_id` and
`is_system`, and `tenant_memberships.organization_id`,
MUST NOT change after insert (trigger raises on UPDATE
of those columns; seed sync creates/updates statements
and names, never re-homes a role). With re-homing
impossible, the trigger's check cannot be invalidated
by a concurrent update.
Direct-SQL assignment of another organization's custom
role, and direct-SQL re-homing of a role or membership,
MUST fail; assignment of a system role in any
organization MUST succeed (§13 proof).

TN-DAT-7: System role rows MUST NOT be edited through
tenant-facing APIs or admin screens. Variation is an
override layer or cloned custom role (§11, D-0010),
never mutation of the seeded row. A role's
`organization_id`/`is_system` are immutable for custom
roles too (TN-DAT-6c). A role's
`organization_id`/`is_system` are immutable for custom
roles too (TN-DAT-6c).

### 6.5 Optional branches — `tenant_branches`

Proposed §14.9 (unresolved): branches are an optional module inside this
package. A product that needs branches enables them; a
product that does not, ignores them at zero cost.

`tenant_branches`: `id`, `organization_id` FK, `code`
(unique per organization, immutable), `name`, `status`
(`active|closed`), timestamps. Memberships MAY carry a
nullable `branch_id` (composite FK guaranteeing same-org,
as TN-DAT-6); role statements MAY scope by branch through
the existing `resource_id` mechanism — no second
permission system.

TN-BRN-1: Enablement is one declaration in the register
module / composition root. Disabled: no branch tables in
the product's migrations, no branch routes, no branch
permissions derived (TN-REG-8), membership `branch_id`
absent or always NULL. Enabled later is additive
(migration adds table + column); disabling after use is a
product data decision, never a package migration that
drops tenant data silently.

TN-BRN-2: Branch is a scoping unit, not a tenant: it has
no owner, no roles of its own, no invitations, no code
subdomain. Permission checks remain organization-scoped;
branch scoping narrows visibility of product data where
the product declares it, enforced by the same resolver
plus RLS branch context where declared (§6.6).

### 6.6 Row Level Security — mandatory

Proposed §14.3 (unresolved): RLS MUST be adopted. This is a named
divergence/improvement over books, which runs service-
level `organization_id` scoping only (RLS opt-in, never
applied; its stateless driver could not carry session
state). Platform does not inherit that limitation as a
design: the driver/runtime ruling (#129, evidence #165)
MUST select a stack that carries transaction-local
context, and this package's conformance depends on it.

TN-RLS-1: Every tenant-owned table (`tenant_*` and, by
product obligation, product tables carrying
`organization_id`) MUST have RLS enabled and forced, with
policies keyed on transaction-local context
(`SET LOCAL app.organization_id`, set by the store port
inside the transaction — never session-level state that
can leak across pooled connections). No context set means
no rows visible and no writes accepted: fail closed.

TN-RLS-2: RLS is a second, independent layer under
service-level scoping, never a replacement: services
still filter by organization and verify membership
(TN-SEC-1); RLS catches the query that forgot. System-
role rows (`organization_id IS NULL`) are readable under
a declared policy and writable only by the seed-sync
role/context. Branch context (`app.branch_id`) applies
only where a product declares branch-scoped tables
(TN-BRN-2).

TN-RLS-3: The application DB role MUST NOT bypass RLS
(no `BYPASSRLS`, not table owner); migrations and seed
sync run under a separate, named role/context. Policy
definitions ship with `./drizzle` beside the tables
(D-0006); the product's migrations apply them, and a
consumer without policies applied is non-conforming, not
a supported mode.

TN-RLS-4: Conformance MUST prove at the database level
(§13): with organization A's context set, a query with
the service filter deliberately omitted returns zero of
organization B's rows and cannot insert/update into B;
with no context, tenant tables return nothing. A driver
or runtime that cannot carry transaction-local context
fails this package's conformance — that constraint binds
the #129 driver ruling, recorded here so it cannot be
traded away silently.

## 7. Service surface

`createTenantService(deps)` returns grouped factories.
Every method returns `Result<T, TenantError>`; no throws
for domain failures. All mutating methods emit audit
events through the sink port (TN-PRT-5).

### 7.1 Organizations

Create (transaction: organization + owner membership +
system-role assignment + product `seedDefaults` hook),
get/list-for-identity, update profile, suspend/reactivate/
close, code availability check. TN-SVC-1: org creation
MUST be atomic including `seedDefaults`; a seed failure
rolls back the organization — never a half-created tenant.
Limits (e.g. organizations per identity) are asked through
the entitlements port before the transaction (TN-PRT-4).

### 7.2 Memberships and organization-scoped users

List, get, update type/username, remove (never the sole
owner), leave (never the sole owner), transfer ownership.
TN-SVC-2: Removing or demoting the last owner MUST fail
with a named error; transfer first is the only path.

Create organization-scoped user (TN-DAT-8): admin creates
username + initial credential through the auth port,
membership + role assignment in one transaction, audit
emitted. Disable/enable follows membership status.
Conversion to a general account is a named, audited
operation (§6.2), permission-gated separately from member
management. Sign-in resolution by org `code` + username
is an auth-facing lookup this package serves; credential
verification stays in auth.

### 7.3 Invitations

Create (role required, limit-checked), resend (rotates
token), revoke, accept by token, list pending. Delivery
is the product's adapter via port; the package never sends.

### 7.4 Roles and permission evaluation

Role CRUD for custom roles (entitlement-gated,
`feature.custom_roles` in books), statement replace,
assign/unassign, catalog read (derived, §5).

TN-SVC-3: The evaluator is a pure function over statements:
DENY wins over ALLOW, implicit deny when nothing matches,
wildcards (`*:*`, `party:*`, `*:read`) and optional
`resource_id` scoping. Books proves this semantics;
characterisation tests pin it before any port (plan S0).

TN-SVC-4: Escalation guard: an actor MUST NOT grant
statements broader than their own effective set
(`grantsAll` check from books), nor assign roles they
could not themselves hold, unless owner. Checked in the
service, tested negatively.

TN-SVC-5: The resolver MUST read membership and assignment
fresh on every check; statement sets MAY be cached with a
short TTL (books: 60s) keyed by role version. Membership
removal and assignment change MUST take effect immediately;
only statement-content edits may lag by the TTL, and the
lag MUST be documented to consumers.

### 7.5 Seed sync

TN-SVC-6: `syncSystemRoles(registry)` MUST be idempotent,
transactional, and exact-sync: after it runs, system roles
and statements match the registry file exactly. It MUST
NOT delete tenant custom roles or assignments, and MUST
report a summary (created/updated/unchanged). One seed
command per product API runs all kernel seeds (D-0007);
definitions are validated against the registry before write.

### 7.6 Branches (optional module)

Only when enabled (TN-BRN-1): branch CRUD, assign member
to branch, list members by branch. Same Result/error/
audit conventions; `branch` registry actions gate every
route. Disabled products get no service surface beyond an
explicit not-enabled error if called.

### 7.7 Checker

`can(identityId, organizationId, action, resourceId?)` and
`assertCan(...)` for service-to-service use, plus
`effectivePermissions(...)` for UI presentation. TN-SVC-7:
UI presentation MUST derive from the same resolver as
enforcement; a permission the UI shows but the API denies
(or reverse) is a defect, not a presentation choice.

## 8. Ports and dependencies

TN-PRT-1: Store port with an atomicity contract, as auth
`ports.ts`: which multi-row operations are one transaction
is stated per method; the drizzle store keeps raw-SQL race
handling visible; `./testing` ships a memory store
implementing the same port with the same semantics.

TN-PRT-2: Identity port: resolve `identityId` existence,
display facts and `scoped_organization_id` from
`@avuny/auth`, and create/bind/disable/convert
organization-scoped identities (TN-DAT-8) — auth owns
credentials and the single binding record
(`scoped_organization_id`, immutable except audited
conversion); this package owns the membership lifecycle
that drives it. The port contract states its atomicity:
transaction participation where the product database is
shared, otherwise idempotency-key creation plus
compensating disable (TN-DAT-8). This package never
reads auth tables directly.

TN-PRT-3: Clock/id ports (`now`, id generator) injected for
deterministic tests, as auth.

TN-PRT-4: Entitlements/limits port: `checkLimit(orgId,
limitKey)`, `hasFeature(orgId, featureKey)` — custom-role
gating and member/org limits ask here; absence of the port
means unlimited, explicitly, never silently. This port is
the whole tenant↔entitlements surface (TN-REG-9): tenant
asks, entitlements decides plan grants, neither reads the
other's tables. This port is
the whole tenant↔entitlements surface (TN-REG-9): tenant
asks, entitlements decides plan grants, neither reads the
other's tables.

TN-PRT-5: Audit sink port receiving registry-derived event
shapes; delivery port for invitation messages; optional
cache port for statement sets (TN-SVC-5). Logger injected;
package reads no env, no secrets, no globals.

TN-PRT-6: Geo reference port (§14.10/13): country, state,
currency and timezone reference data lives in a separate
package (`@avuny/geo` proposed), maintained once for all
products. Tenant stores only reference codes/ids on the
organization (country, currency, timezone defaults) and
validates them through the geo port/package; it MUST NOT
copy geo tables or seed lists. A product without geo
needs declares no geo fields; the port is then absent,
explicitly.

## 9. Routes and middleware

TN-RTE-1: `./hono` exports a route factory
(`createTenantRoutes(deps)`) using `createRoute` OpenAPI
shapes, mounted by the product composition root. Proposed
surface (final paths are Khaled's to judge):

- `POST /organizations`, `GET /organizations` (mine),
  `GET|PATCH /organizations/{orgId}`,
  `POST /organizations/{orgId}/suspend|reactivate|close`,
  `POST /organizations/{orgId}/transfer-ownership`
- `GET /organizations/{orgId}/members`,
  `PATCH|DELETE /organizations/{orgId}/members/{memberId}`
- `POST|GET /organizations/{orgId}/invitations`,
  `DELETE .../invitations/{id}`, `POST /invitations/accept`
- `GET|POST /organizations/{orgId}/roles`,
  `GET|PATCH|DELETE .../roles/{roleId}`,
  `PUT .../roles/{roleId}/statements`,
  `POST|DELETE .../members/{memberId}/roles/{roleId}`
- `GET /organizations/{orgId}/permission-catalog`,
  `GET /me/organizations`, `GET /me/permissions?orgId=`
- `POST /organizations/{orgId}/org-users` (create
  organization-scoped user, TN-DAT-8),
  `POST .../org-users/{memberId}/convert` (audited
  conversion to general account)
- Branches, only when enabled (TN-BRN-1):
  `GET|POST /organizations/{orgId}/branches`,
  `GET|PATCH|DELETE .../branches/{branchId}`,
  `PUT .../members/{memberId}/branch`

TN-RTE-2: `requirePermission(action)` middleware and a
tenant-context middleware MUST ship with the package:
resolve identity (auth), resolve membership fresh, enforce
org status gate, evaluate statements, attach tenant
context — including setting the transaction-local RLS
context for every tenant-scoped transaction the request
opens (TN-RLS-1); a route that queries tenant tables
outside that context fails closed by policy, not by
convention. Books proves this at ~247 consumer files; product
routes declare the registry action, nothing else.

TN-RTE-3: Every tenant-scoped route MUST take `orgId` from
the path and verify membership against it; an `orgId` in a
body or header MUST NOT widen access (TN-SEC-1).

## 10. Errors

TN-ERR-1: Errors are stable codes plus message keys in
`./contracts` (e.g. `tenant.organization_not_found`,
`tenant.not_a_member`, `tenant.permission_denied`,
`tenant.last_owner`, `tenant.code_taken`,
`tenant.code_reserved`, `tenant.invitation_expired`,
`tenant.role_escalation`, `tenant.limit_reached`,
`tenant.feature_not_enabled`, `tenant.org_suspended`,
`tenant.org_closed`, `tenant.username_taken`,
`tenant.identity_scoped_to_organization`,
`tenant.branch_not_found`, `tenant.branches_not_enabled`,
`tenant.mode_not_found`). No translations in the package;
products map keys to EN/AR. Denied vs not-found MUST NOT
leak cross-tenant existence (TN-SEC-4).

## 11. Admin configuration contract

Global rule, not restated here:
[`.agents/rules/35-configuration.md`](../../../.agents/rules/35-configuration.md)
+ D-0010 — classification test, seed-sync semantics,
versioned admin configuration (immutable versions,
rollback as new version, export/import add/override/
replace with dry-run validation), grey-zone override
layer, fallback never blocks signup. This section is
only the tenant classification under that rule.

| Tenant data | Bucket |
|---|---|
| Modules, actions, permission keys, events, `access:mode`, member types | 1 code + seed sync (register module) |
| System-role definitions | 1 code + seed sync; immutable definition, variation via override layer or cloned custom role |
| Reserved codes, locale defaults | 1 seed data, product-declared |
| Plans, feature/limit grants, business applications/app types, platform settings, module overrides | 2 admin configuration, versioned, import/export |
| System-role override layer | 2 admin configuration over the seed; removing it restores the shipped default |
| Organizations, memberships, invitations, custom roles, assignments, branch records | 3 org/user operational data |

TN-ADM-1: Admin screens present grants derived from the
registry, never hand-typed keys; plans/features/limits
are edited as versioned admin configuration per the
global rule, via entitlements.

TN-ADM-2: Custom roles are tenant-admin data (bucket 3),
gated by entitlement (`feature.custom_roles`), editable
per plan. System roles remain code-defined and
exact-synced (TN-SVC-6); admin variation layers over the
seed or clones to a custom role, never edits the
seed-owned row (D-0010).

TN-ADM-3: Invalid or missing admin data MUST degrade to
the shipped default and log; it MUST NOT block organization
creation, invitation acceptance, or sign-in.

## 12. Scaffolding checklist for a new product

1. Add `@avuny/auth` + `@avuny/tenant` (plus `@avuny/geo`
   if the product uses geo reference data); re-export
   table definitions AND RLS policies in the product db
   package; generate migrations (product-owned, D-0006);
   provision app/seed DB roles per TN-RLS-3. Decide
   branches on or off — one declaration (TN-BRN-1).
2. Write the register module: modules, actions, features,
   limits, product-modules, system roles (start from core
   modules + Administrator-equivalent seed).
3. Wire composition root: pool, store, identity port,
   entitlements port (or explicit unlimited), audit sink,
   delivery adapter, logger.
4. Mount route factory; gate product routes with
   `requirePermission(action)`; add tenant context.
5. Add the one seed command; run it in deploy; verify
   summary output.
6. Admin app: plan/feature/limit editing over derived
   catalog; custom-role screens if the plan sells them.
7. Conformance suite (§13) green against the product's
   registry, including the RLS database-level proof
   (TN-RLS-4); staging proof: signup → create org (code
   subdomain resolves) → invite → accept → assign role →
   denied action actually denied → org-scoped user signs
   in by username inside its org and nowhere else.

TN-SCF-1: If a step needs tenant/RBAC logic written in the
product, that is a package defect or a named divergence —
never silent product-side reimplementation.

conformance criteria

A conforming implementation MUST prove, with tests named by
requirement id: evaluator semantics incl. deny-wins,
wildcards, resource scope (TN-SVC-3); escalation guard
negative cases (TN-SVC-4); exactly-one-owner: concurrent
transfers serialize, direct-SQL demote/remove/delete of
the sole owner fails at commit, an organization committed
without an owner fails, transfer succeeds with exactly
one owner throughout (TN-DAT-3); cross-org assignment
impossible at DB level by direct SQL, system-role
assignment succeeds in any organization, role/membership
re-homing fails, invitation role guard likewise
(TN-DAT-6); registry/entitlements boundary: tenant asks
only through the port, a denied feature blocks custom
roles without tenant reading plan tables (TN-REG-9,
TN-PRT-4); removal effective
immediately despite cache (TN-SVC-5, TN-DAT-4); invitation
hash/expiry/single-use (TN-DAT-5); seed sync idempotent and
exact, custom roles untouched (TN-SVC-6); org creation
atomic with seedDefaults (TN-SVC-1); status gates on every
route (TN-DAT-2); IDOR suite: foreign orgId in path, body
and header all denied without existence leak (TN-SEC-1/4);
registry validation failures (TN-REG-5); `access:mode`
grant/deny incl. unknown mode (TN-REG-7); admin fallback
never blocks signup (TN-ADM-3); memory store and drizzle
store pass the same port suite (TN-PRT-1); RLS proof on
real Postgres: foreign rows invisible and unwritable with
the service filter omitted, no-context fail-closed, app
role cannot bypass (TN-RLS-1/3/4); branches disabled =
no tables/routes/permissions, enabled = same-org branch
assignment enforced and branch-scoped visibility proven
(TN-BRN-1/2); organization-scoped user cannot join/create/own another
organization, general sign-in rejects scoped identities,
org sign-in rejects foreign usernames, removal disables
sign-in and revokes sessions, failed creation leaves no
enabled orphan, conversion audited and only after a
verified general identifier (TN-DAT-8); invitation identifier generic in
contract while product UI accepts email only (TN-DAT-5).

## 14. Decisions — one approved, the rest unresolved

### 14.1 APPROVED — one package, separate internal domains

Owner decision 8 by `khni`
(https://github.com/avuny/platform/issues/420#issuecomment-8253385924):
one `@avuny/tenant` package containing clearly separated
internal domains and exports for tenancy, organizations,
membership, invitations, roles, permissions, and
tenant-related administration/configuration contracts.
Tenancy and RBAC remain distinct architectural domains
inside the one package. D-0007 is amended to replace
`@avuny/tenancy` + `@avuny/rbac` with `@avuny/tenant`
(registry and seed semantics preserved); #56/#57 are
reconciled with this direction (criteria map in
`IMPLEMENTATION-PLAN.md`; neither issue closes on this
docs PR). This approves the package boundary only — not
the whole SPEC, and not production code: no production
implementation code until the complete Gate G0 SPEC is
reviewed and approved; after G0 the planned gates remain,
including schema validation and real consumer evidence
from Books and a second product.

### 14.2–14.15 UNRESOLVED — awaiting complete Gate G0 approval

Each item below is unresolved. The body of this SPEC
states the recommended alternative so it can be judged
concretely; recommending is not approving, and silence
is not approval. Owner: Khaled, at Gate G0.

#### 14.2 Vocabulary
- Question: is the model `organization` with per-product
  display vocabulary (gym/space/workspace), or per-product
  model names?
- Alternatives: (a) one model name, display term as data;
  (b) schema/code fork per product term.
- Consequences: (a) one schema, translations carry the
  term; (b) every query, route and test forks.
- Recommendation: (a), as §3.
- Migration: none yet (docs only); (b) after code would
  rename tables/columns in every consumer.
- Dependencies: product UI copy, EN/AR message keys.

#### 14.3 Row Level Security
- Question: is Postgres RLS mandatory in every consumer,
  optional, or absent (service-level scoping only, as
  books)?
- Alternatives: (a) mandatory, transaction-local context,
  fail-closed (§6.6); (b) optional per product; (c) none.
- Consequences: (a) second isolation layer, binds the
  driver/runtime to transaction-local context (#129);
  (b) two conformance levels forever; (c) one forgotten
  filter leaks across tenants.
- Recommendation: (a) TN-RLS-*.
- Migration: policies + app/seed DB roles in every
  consumer migration; retrofitting after launch is a
  data-access audit, not a flag flip.
- Dependencies: driver ruling #129 / evidence #165,
  product DB roles, pool behaviour.

#### 14.4 Member types
- Question: generic `owner|managed|portal` types, or
  product-defined types?
- Alternatives: (a) generic three, products use a subset;
  (b) free-text product types.
- Consequences: (a) lifecycle rules (owner invariants,
  portal limits) are package logic; (b) rules leak into
  every product.
- Recommendation: (a), §6.2.
- Migration: adding a type later is a check-constraint
  change per consumer; removing one is data migration.
- Dependencies: portal/member policy per product (#56).

#### 14.5 Per-org username / organization-scoped users
- Question: may an admin create a user bound to one
  organization only, signing in by per-org username?
- Alternatives: (a) yes, binding home = auth identity
  `scoped_organization_id` (TN-DAT-8); (b) username column
  only, general account; (c) no per-org users.
- Consequences: (a) strongest isolation, needs the auth
  contract change; (b) user can join other orgs, weaker
  than the stated need; (c) products invent it.
- Recommendation: (a), with conversion audited.
- Migration: auth column + sign-in resolution change;
  existing general accounts unaffected (NULL binding).
- Dependencies: `@avuny/auth` identity/session contract,
  invitation identifier policy (§14.14).

#### 14.6 Code / subdomain
- Question: is organization `code` the tenant subdomain /
  URL slug platform-wide?
- Alternatives: (a) yes, unique, immutable, never reused
  (TN-DAT-1); (b) code is internal only, routing by id.
- Consequences: (a) readable tenant URLs, reserved-code
  policy and DNS/wildcard concerns; (b) opaque URLs,
  org-scoped username sign-in loses its resolver.
- Recommendation: (a).
- Migration: changing after launch breaks links,
  invitations and subdomains; decide before first tenant.
- Dependencies: deployment/DNS, reserved codes seed (#56),
  auth sign-in resolution (§14.5).

#### 14.7 `access:mode`
- Question: does the generic registry include the virtual
  scopable `access:mode` resource (books-proven)?
- Alternatives: (a) in the generic registry, modes are
  product data (TN-REG-7); (b) product-local extension.
- Consequences: (a) evaluator/catalog handle it once;
  (b) each product re-implements mode grants.
- Recommendation: (a).
- Migration: registry-only; stored statements are text,
  no schema change either way before code.
- Dependencies: books mode catalog, product register
  modules.

#### 14.8 Table prefix
- Question: `tenant_` prefix for all package tables?
- Alternatives: (a) `tenant_`; (b) no prefix; (c) per-domain
  prefixes.
- Consequences: (a) ownership obvious in a shared product
  database, matches `auth_`; (c) fragments one package.
- Recommendation: (a), §6.
- Migration: renaming after consumers migrate is a
  per-consumer migration; free now.
- Dependencies: D-0006 table ownership, product db layout.

#### 14.9 Branches
- Question: are branches an optional module inside this
  package, product tables, or out?
- Alternatives: (a) optional module, zero cost disabled
  (TN-BRN-*); (b) product tables referencing tenant;
  (c) always-on kernel tables.
- Consequences: (a) one branch-scoping mechanism;
  (b) each product re-derives branch permissions/RLS;
  (c) products without branches pay schema/routes.
- Recommendation: (a).
- Migration: enabling later is additive; disabling after
  use is a product data decision.
- Dependencies: erp branch need, RLS branch context
  (§14.3), membership `branch_id` FK.

#### 14.10/14.13 Geo and reference data
- Question: geo/currency/timezone/tax reference data in
  tenant, a separate package, or per product?
- Alternatives: (a) separate `@avuny/geo`, tenant uses a
  port/reference only (TN-PRT-6); (b) inside tenant;
  (c) copied per product.
- Consequences: (a) maintained once, own lane/gate;
  (b) tenant bloats with non-tenant data; (c) drift.
- Recommendation: (a).
- Migration: tenant stores reference codes only, so the
  geo package can land after tenant without tenant schema
  change.
- Dependencies: geo package docs-first lane, product
  locale/currency defaults.

#### 14.11 POS PIN / device access
- Question: POS PIN in this package or product auth
  extension?
- Alternatives: (a) out — product concern (§2); (b) in
  tenant membership; (c) in auth.
- Consequences: (a) kernel stays generic; (b) every
  product inherits POS semantics; (c) auth owns a
  credential-like secret, plausible but wider auth scope.
- Recommendation: (a); POS PIN stays erp (#56 seed note).
- Migration: none for tenant; a later move into auth is
  an auth decision, not a tenant schema change.
- Dependencies: erp POS, auth credential policy.

#### 14.12 Org-structure / departments
- Question: department/org-structure trees in tenant?
- Alternatives: (a) out — product tables, branches the
  one exception (§14.9); (b) generic tree in tenant.
- Consequences: (a) tenant stays the isolation boundary;
  (b) HR-shaped semantics leak into every product.
- Recommendation: (a).
- Migration: product tables can reference organization /
  branch later without tenant change.
- Dependencies: erp HR/org modules, branch decision.

#### 14.14 Invitation identifier
- Question: generic identifier (email/phone/username) in
  contract/schema from day one, frontend email-only first?
- Alternatives: (a) generic backend, email-only UI first
  (TN-DAT-5); (b) email-only everywhere; (c) all types in
  UI immediately.
- Consequences: (a) no schema narrowing to undo;
  (b) phone/username invites become a migration + contract
  break; (c) delivery/verification scope grows now.
- Recommendation: (a).
- Migration: (a) none later; (b)→generic is schema +
  contract change in every consumer.
- Dependencies: auth identifier verification policy,
  delivery adapters, §14.5 scoped users.

#### 14.15 System-role admin overrides
- Question: may admins edit seeded system roles, or only
  layer overrides / clone to custom roles (D-0010 draft
  in this PR, global rule `35-configuration.md`)?
- Alternatives: (a) definition immutable, override layer
  or cloned custom role (§11); (b) direct admin edit of
  seeded rows; (c) no variation at all.
- Consequences: (a) seed sync stays exact, variation is
  versioned admin data; (b) deploy seed and admin fight,
  drift per organization; (c) products fork system roles.
- Recommendation: (a).
- Migration: override storage is additive; (b) adopted
  later would need reconciling edited seeded rows.
- Dependencies: D-0010 / `35-configuration.md` approval
  at G0, entitlements custom-role gate, admin app.

## 15. Security invariants (summary)

TN-SEC-1: Tenant scope comes from verified membership,
never from client-supplied ids alone. TN-SEC-2: Same-org
assignment enforced in DB (TN-DAT-6). TN-SEC-3: Removal and
unassignment are immediate. TN-SEC-4: Cross-tenant probing
returns indistinguishable not-found/denied. TN-SEC-5:
Escalation guard on every grant path, including admin
override layer, config import, and seed sync. TN-SEC-6: Tokens hashed at rest,
secrets never enter the package, logs redact invitation
tokens and recipient fields. TN-SEC-7: RLS fail-closed is
an invariant, not a deployment option (TN-RLS-1/3): no
transaction context, no tenant rows; app role never
bypasses. TN-SEC-8: An organization-scoped identity's
binding is enforced auth-side and service-side together;
neither layer alone is trusted (TN-DAT-8).
