# @avuny/tenant — Specification

Status: draft for Khaled's judgement (Gate G0, 2026-12-27);
§14 decisions ruled by Khaled 2026-12-27 11:51 EET and
applied throughout; system-role overrides closed by
D-0010 (global configuration rule, §11).
Docs-only: no code is authorised by this document until
Khaled approves it. This package is the base template for
all reusable SaaS packages in avuny/platform, modelled on
`@avuny/auth`: logic maintained once for every product,
data declared per product and configured from its admin app.

Words MUST, MUST NOT, SHOULD and MAY are normative. Ruled
decisions are recorded in §14 with Khaled's date. Requirement
ids `TN-xxx-n` are stable: cite them in PRs and tests,
never renumber, retire by marking superseded.

Evidence base: avuny/books at `a5915c8fb` (organization
module ~2,900 LOC, role ~4,600, organization-user ~3,268,
organization-invitation ~2,307, contracts registry ~1,592
LOC over ~90 modules) and platform `@avuny/auth` as the
shape template. D-0005 books-first and D-0007 SaaS kernels
bind this spec; where it diverges, the divergence is named.
Khaled's 2026-12-27 rulings supersede D-0007's package
split (one `@avuny/tenant`, §14.1) and add two named
improvements over books: mandatory Row Level Security
(§6.6) and optional branches (§6.5). A D-0007 amendment is
owed before code (plan Gate G0).

## 1. Purpose and scaffolding outcome

TN-PUR-1: `@avuny/tenant` MUST provide every Avuny SaaS
product the same tenant base: organization/tenant,
membership, invitation, ownership transfer, org status
gates, tenant context, and role-based permissions
evaluated over a product-owned module/permission registry,
in one package (tenancy + RBAC subdomains, §14.1).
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
`./testing` (D-0003 dist exports); errors as codes plus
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
  an optional module inside this package (§6.5, §14.9) —
  enabled per product, ignored otherwise.
- Geo, currency, timezone and tax reference data: a
  separate package (`@avuny/geo` proposed, §14.10/13).
  Tenant MAY use it through a port/reference (TN-PRT-6);
  it MUST NOT own or copy that data.
- POS PIN / device access (§14.11) and org-structure trees
  / departments (§14.12), HR records: product concerns,
  out of this package. Optional branches (§6.5) are not
  org-structure; they are the one ruled exception.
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

## 6. Data model

Table prefix: `tenant_` (ruled §14.8, as auth uses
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
`type` (`owner|managed|portal`, ruled §14.4 — generic
SaaS types; a product MAY use only `owner`+`managed`),
`username` (unique per organization when present, §14.5),
`branch_id` FK nullable (only when branches enabled,
§6.5), `status` (`active|removed`), `created_at`,
`removed_at`, `removed_by`.

TN-DAT-3: There is no `owner_id` on the organization.
Ownership is a membership of type `owner`; a partial
unique index MUST guarantee exactly one active owner per
organization. Ownership transfer is one transaction:
demote/promote atomically, never zero or two owners.

TN-DAT-4: Memberships are removed, never deleted, so audit
and historical attribution survive. A removed membership
MUST fail every permission resolution immediately
(TN-SEC-3), cache notwithstanding.

TN-DAT-8: Organization-scoped users (§14.5, stronger than
a username column): an organization admin MAY create a
specific user for that organization only. The service
asks the auth identity port (TN-PRT-2) to create an
identity bound to the organization (`scoped_organization_id`
recorded auth-side or on the membership, per auth's
contract), with a per-organization `username` as its
sign-in handle inside that organization (resolved with
the org `code`, §14.6). Lifecycle rules: the identity
MUST NOT join, be invited to, or create another
organization, and MUST NOT own an organization; removal
from its organization disables sign-in; conversion to a
general account is an explicit, audited product flow
(verified general identifier attached, binding lifted),
never a side effect. A general identity MAY also hold a
per-org username on its membership without being scoped.
Username uniqueness is per organization among live
memberships; a removed membership's username MUST NOT be
reused while audit attribution would be ambiguous —
product policy declares the reuse window, default never.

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
`tenant_role_assignments`: `membership_id` + `role_id`,
with a composite FK / check guaranteeing the role belongs
to the same organization as the membership (system roles
excepted by the NULL rule).

TN-DAT-6: Cross-organization role assignment MUST be
impossible at the database level, not only in service
code. This is the IDOR backstop (TN-SEC-2).

TN-DAT-7: System role rows MUST NOT be edited through
tenant-facing APIs or admin screens. Variation is an
override layer or cloned custom role (§11, D-0010),
never mutation of the seeded row.

### 6.5 Optional branches — `tenant_branches`

Ruled §14.9: branches are an optional module inside this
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

Ruled §14.3: RLS MUST be adopted. This is a named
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

TN-PRT-2: Identity port: resolve `identityId` existence and
display facts from `@avuny/auth`, and create/bind/disable
organization-scoped identities (TN-DAT-8) — auth owns
credentials and the binding record; this package owns the
membership lifecycle that drives it. This package never
reads auth tables directly.

TN-PRT-3: Clock/id ports (`now`, id generator) injected for
deterministic tests, as auth.

TN-PRT-4: Entitlements/limits port: `checkLimit(orgId,
limitKey)`, `hasFeature(orgId, featureKey)` — custom-role
gating and member/org limits ask here; absence of the port
means unlimited, explicitly, never silently.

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

## 13. Conformance criteria

A conforming implementation MUST prove, with tests named by
requirement id: evaluator semantics incl. deny-wins,
wildcards, resource scope (TN-SVC-3); escalation guard
negative cases (TN-SVC-4); exactly-one-owner under
concurrent transfer (TN-DAT-3); cross-org assignment
impossible at DB level (TN-DAT-6); removal effective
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
(TN-BRN-1/2); organization-scoped user cannot join/create
another organization, removal disables sign-in, conversion
audited (TN-DAT-8); invitation identifier generic in
contract while product UI accepts email only (TN-DAT-5).

## 14. Decisions ruled (Khaled, 2026-12-27 11:51 EET)

| # | Decision | Ruling |
|---|---|---|
| 1 | Naming/split | One tenancy package incl. roles: `@avuny/tenant`, tenancy+RBAC subdomains. Supersedes D-0007 package split (registry/seed semantics kept); D-0007 amendment + #56/#57 fold owed at Gate G0 |
| 2 | Vocabulary | Model `organization`; display term per product is data |
| 3 | Row Level Security | MUST be adopted (§6.6, TN-RLS-*). Named improvement over books (none applied); binds driver ruling #129 |
| 4 | Member types | `owner|managed|portal` generic; products may use a subset |
| 5 | Per-org username | Yes, stronger: create a specific user for only a specific organization (TN-DAT-8) |
| 6 | Code/subdomain | Yes: `code` is the tenant subdomain/URL slug (TN-DAT-1) |
| 7 | `access:mode` | Yes, in the generic registry (TN-REG-7) |
| 8 | Table prefix | `tenant_` |
| 9 | Branches | Optional module in the package (§6.5): product enables if needed, ignores if not, zero cost unused |
| 10/13 | Geo etc. | Separate package (`@avuny/geo` proposed); tenant may use it via port/reference, never owns it (TN-PRT-6) |
| 11 | POS PIN | Out — product auth extension |
| 12 | Org-structure | Out — departments are product tables; optional branches are the exception |
| 14 | Invitation identifier | General identifier like books (email/phone/username) in contract/schema; frontend accepts email only first (TN-DAT-5) |
| 15 | System-role admin overrides | Ruled by D-0010 (Khaled, 2026-12-27): definition immutable except by code seed; variation via admin override layer or cloned custom role, never editing seed-owned rows (§11) |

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
