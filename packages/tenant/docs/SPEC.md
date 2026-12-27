# @avuny/tenant — Specification

Status: draft for Khaled's judgement (Gate G0, 2026-12-27).
Docs-only: no code is authorised by this document until
Khaled approves it. This package is the base template for
all reusable SaaS packages in avuny/platform, modelled on
`@avuny/auth`: logic maintained once for every product,
data declared per product and configured from its admin app.

Words MUST, MUST NOT, SHOULD and MAY are normative. Items
marked **DECISION NEEDED** are open choices Khaled rules on
before the affected behaviour is implemented; an
implementation MUST NOT silently pick a side. Requirement
ids `TN-xxx-n` are stable: cite them in PRs and tests,
never renumber, retire by marking superseded.

Evidence base: avuny/books at `a5915c8fb` (organization
module ~2,900 LOC, role ~4,600, organization-user ~3,268,
organization-invitation ~2,307, contracts registry ~1,592
LOC over ~90 modules) and platform `@avuny/auth` as the
shape template. D-0005 books-first and D-0007 SaaS kernels
bind this spec; where it diverges, the divergence is named.

## 1. Purpose and scaffolding outcome

TN-PUR-1: `@avuny/tenant` MUST provide every Avuny SaaS
product the same tenant base: organization/tenant,
membership, invitation, ownership transfer, org status
gates, tenant context, and role-based permissions
evaluated over a product-owned module/permission registry.

TN-PUR-2: The outcome is scaffolding speed. A new product
MUST reach "users sign up, create an organization, invite
members, assign roles, and every route is permission-gated"
by declaring data (one register module, system-role seeds,
composition-root wiring — §12), not by writing tenant or
RBAC logic. Target: under one day of wiring for a product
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

In scope: registry contract and derivation (§5), data model
(§6), service surface (§7), ports (§8), route factory and
middleware (§9), errors (§10), admin configuration contract
(§11), scaffolding checklist (§12), conformance (§13).

Out of scope, owned elsewhere:

- Identity, credentials, sessions: `@avuny/auth`. This
  package consumes `identityId` only (TN-PRT-2).
- Plans, subscriptions, quotas enforcement mechanics:
  `@avuny/entitlements`. This package asks through a port
  (§8) and never prices or bills.
- Product domain modules (party, item, workout, …): the
  product. They register in the registry; they are not here.
- Workspace/branch/space layers below the tenant: product
  tables referencing the tenant (D-0007), §14 decision 9.
- Geo, currency, tax reference data: product/platform data
  packages, §14 decision 10.
- POS PIN, org-structure trees, HR records: product
  concerns, §14 decisions 11–12.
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
  organization, exact-synced at deploy (§7.5). Custom
  roles are admin-created data, entitlement-gated (§11).

## 4. Ownership split

| Concern | Package owns | Product owns | Admin-configured data |
|---|---|---|---|
| Tenant/org logic, status gates | ✓ | | |
| Membership, invitation, ownership | ✓ | | |
| Permission evaluator, resolver, middleware | ✓ | | |
| Registry derivation (catalog, events, sidebar) | ✓ | | |
| Table definitions (`./drizzle`) | ✓ | migrations, DB, pool | |
| Module/action/event declarations | core modules only | ✓ register module | |
| System role definitions | seed-sync machinery | ✓ seed data | overrides (§11) |
| Custom roles, assignments | machinery + guards | | ✓ per organization |
| Plans, features, limits | port only | catalog seed | ✓ plans/entitlements |
| Seed defaults on org creation | transaction + hook | ✓ `seedDefaults` data | |
| Email/SMS delivery | port only | ✓ adapter + templates | |
| Vocabulary, labels | message keys | ✓ translations | display names |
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

## 6. Data model

Table prefix proposal: `tenant_` (auth uses `auth_`).
**DECISION NEEDED** §14.1 covers package naming; the prefix
follows that ruling. All ids UUIDv7, timestamps UTC,
soft-removal over deletion where stated.

### 6.1 `tenant_organizations`

`id`, `code` (unique, immutable, reserved-code list is
product seed data), `name`, `status`
(`active|suspended|closed`), `locale`/`timezone` defaults
(product seed), `created_at`, `updated_at`, `closed_at`.

TN-DAT-1: `code` MUST be unique platform-wide per product
database, immutable after creation, and rejected if
reserved. Whether `code` doubles as a subdomain is
§14 decision 6.

TN-DAT-2: Status gates MUST be enforced in the service
layer on every tenant-scoped operation: `suspended` blocks
writes and member access per policy, `closed` blocks all
access except owner export/closure flows the product
declares. No route may bypass the gate by querying tables
directly.

### 6.2 `tenant_memberships`

`id`, `organization_id` FK, `identity_id` (auth identity,
no FK across package boundary — product may add one),
`type` (`owner|managed|portal`, §14 decision 4),
`username` (unique per organization when present,
§14 decision 5), `status` (`active|removed`),
`created_at`, `removed_at`, `removed_by`.

TN-DAT-3: There is no `owner_id` on the organization.
Ownership is a membership of type `owner`; a partial
unique index MUST guarantee exactly one active owner per
organization. Ownership transfer is one transaction:
demote/promote atomically, never zero or two owners.

TN-DAT-4: Memberships are removed, never deleted, so audit
and historical attribution survive. A removed membership
MUST fail every permission resolution immediately
(TN-SEC-3), cache notwithstanding.

### 6.3 `tenant_invitations`

`id`, `organization_id` FK, `email`/identifier, `role_id`
FK (required — an invitation always lands in a role),
`type`, `token_hash` (never the raw token), `expires_at`
(default 7 days, product-configurable), `status`
(`pending|accepted|revoked|expired`), `invited_by`,
`accepted_by`, timestamps.

TN-DAT-5: Invitation tokens MUST be stored hashed,
single-use, and expiry-checked at acceptance. Acceptance
creates the membership and role assignment in one
transaction with the invitation state change.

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
tenant-facing APIs. Admin overrides, if allowed, are
separate data (§11), never mutation of the seeded row.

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

### 7.2 Memberships

List, get, update type/username, remove (never the sole
owner), leave (never the sole owner), transfer ownership.
TN-SVC-2: Removing or demoting the last owner MUST fail
with a named error; transfer first is the only path.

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

### 7.6 Checker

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
display facts from `@avuny/auth`; this package never reads
auth tables directly.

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

TN-RTE-2: `requirePermission(action)` middleware and a
tenant-context middleware MUST ship with the package:
resolve identity (auth), resolve membership fresh, enforce
org status gate, evaluate statements, attach tenant
context. Books proves this at ~247 consumer files; product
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
`tenant.org_closed`). No translations in the package;
products map keys to EN/AR. Denied vs not-found MUST NOT
leak cross-tenant existence (TN-SEC-4).

## 11. Admin configuration contract

The pattern books proves, generalised: **shipped default
in code + admin row overrides + graceful fallback that
never blocks signup or login.**

TN-ADM-1: Each product's admin app MAY edit, as data:
plans and their feature/limit grants (via entitlements),
business applications/app types, platform settings, module
overrides, and — decision §14.13 — system-role statement
overrides. Assignment and plan screens present grants
derived from the registry, never hand-typed keys.

TN-ADM-2: Custom roles are tenant-admin data, gated by
entitlement (`feature.custom_roles`), editable per plan.
System roles remain code-defined and exact-synced
(TN-SVC-6); if overrides are allowed they layer over the
seed and survive re-sync, and removing an override restores
the shipped default.

TN-ADM-3: Invalid or missing admin data MUST degrade to
the shipped default and log; it MUST NOT block organization
creation, invitation acceptance, or sign-in.

## 12. Scaffolding checklist for a new product

1. Add `@avuny/auth` + `@avuny/tenant`; re-export table
   definitions in the product db package; generate
   migrations (product-owned, D-0006).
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
   registry; staging proof: signup → create org → invite →
   accept → assign role → denied action actually denied.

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
registry validation failures (TN-REG-5); admin fallback
never blocks signup (TN-ADM-3); memory store and drizzle
store pass the same port suite (TN-PRT-1).

## 14. DECISION NEEDED

1. **Naming/split.** Khaled ordered one tenant package
   including roles; D-0007 (approved 2026-12-22) rules two
   kernels `@avuny/tenancy` + `@avuny/rbac`, issues #56/#57.
   Options: (a) one `@avuny/tenant` package with `tenancy`
   and `rbac` subdomains/exports; (b) two packages sharing
   this spec as their base. Recommendation: **(a) one
   package** — auth proves one package can hold a whole
   subsystem; membership and roles are one transaction
   domain (invitation needs role, assignment needs
   membership, owner is both); one package scaffolds a new
   product faster and has one owner; subpath exports keep
   the seam if a split is ever earned. This supersedes the
   D-0007 package split (not its registry/seed semantics)
   and needs a D-0007 amendment. Overridable.
2. **Vocabulary**: organization (erp) vs gym/space
   (workout) as display terms over one model (D-0007 open
   item). Recommend: model `organization`, display data.
3. **RLS second layer**: books has none applied
   (service-level `org_id` + composite FKs; neon-http
   cannot carry session state). Recommend: service-level
   first, RLS only if the driver ruling + Worker runtime
   prove transaction-local context; never claim isolation
   the runtime cannot carry.
4. **Member types**: are `managed`/`portal` generic SaaS
   concepts or books/erp-specific? Recommend: keep the
   three-type enum, products may use only `owner`+`managed`.
5. **Per-org username**: generic or erp-only? Recommend:
   keep, nullable, unique per org when present.
6. **Code as subdomain**: does `code` become the tenant
   subdomain/URL slug platform-wide?
7. **`access:mode`** and similar books mode facets: in the
   generic registry or product extension?
8. **Table prefix**: `tenant_` vs `org_` vs following the
   naming ruling in decision 1.
9. **Workspace/branch** layers: confirm product tables
   referencing tenant (D-0007), never kernel tables.
10. **Geo/currency** reference data: separate data package
    or product-owned?
11. **POS PIN / device access**: out of tenant package?
    Recommend out — product auth extension.
12. **Org-structure trees** (departments): out? Recommend
    out — product tables.
13. **System-role admin overrides** (§11): allowed, or
    system roles immutable except by code seed?
14. **Invitation identifier**: email-only, or phone/
    username identifiers generic from day one?

## 15. Security invariants (summary)

TN-SEC-1: Tenant scope comes from verified membership,
never from client-supplied ids alone. TN-SEC-2: Same-org
assignment enforced in DB (TN-DAT-6). TN-SEC-3: Removal and
unassignment are immediate. TN-SEC-4: Cross-tenant probing
returns indistinguishable not-found/denied. TN-SEC-5:
Escalation guard on every grant path, including admin
overrides and seed sync. TN-SEC-6: Tokens hashed at rest,
secrets never enter the package, logs redact invitation
tokens and recipient fields.
