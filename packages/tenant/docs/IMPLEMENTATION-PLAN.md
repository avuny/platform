# @avuny/tenant — Implementation Plan

Status: draft for Gate G0 — NOT approved. Owner decision 8
by `khni` (https://github.com/avuny/platform/issues/420#issuecomment-8253385924)
approves only the one-`@avuny/tenant` package boundary
(separate internal domains/exports), the D-0007 amendment
and reconciling #56/#57. No production code until the
complete Gate G0 SPEC is reviewed and approved; SPEC
§14.2–§14.15 remain unresolved with alternatives and
recommendations. Docs-only. Spec: `SPEC.md` (TN-xxx-n
ids). Precedent: sync trio docs (SPEC normative, plan
evidence-mapped, progress tracked) and `@avuny/auth` as
the shape template.

## Evidence map — books at `a5915c8fb`

COPY = port behaviour as proven. ENHANCE = port plus named
improvement. FIX = books behaviour is defective, change
named. DELETE = books-used audit says abandon. ADD = no
books equivalent, new platform work. Every row cites its
source; re-verify paths at slice start (books may move).

| Area | Verdict | Books source | Notes |
|---|---|---|---|
| Registry: modules/actions/facets, ~90 modules | COPY | `packages/contracts/src/**` register modules (~1,592 LOC) | Derivation of catalog/events/sidebar; text columns, no migration on registry change (TN-REG-3/4) |
| Product-modules: 22 commercial units, `dependsOn` cycle-checked | COPY | contracts product-modules (~502 LOC) | Feeds entitlements presentation |
| Permission catalog, typed `PermissionKey` | COPY | contracts; platform `packages/contracts/src/role/` already migrated | Reuse migrated role contracts; do not fork |
| Statement evaluator: ALLOW/DENY, deny-wins, implicit deny, wildcards, `resourceId` | COPY | `apps/server/src/api/modules/role/**` (~4,600 LOC) | Pure function; characterisation first (S0) |
| System roles code-defined (Administrator `*:*` minus `delete:organization`; HR derived by prefix) | COPY pattern, product data | role module seeds | Definitions become product seed data, machinery generic |
| `syncSystemRoles`: idempotent, tx, exact-sync, never deletes roles | COPY | role module seed | TN-SVC-6; summary reporting ADD |
| Resolver: membership fresh + 60s statement cache | COPY | role module resolver | TN-SVC-5; cache keyed by role version ENHANCE |
| `requirePermission` middleware (~247 consumer files) | COPY | server middleware + role module | TN-RTE-2; tenant-context middleware ADD |
| Organization: code unique/immutable/reserved, status active/suspended/closed | COPY | `apps/server/src/api/modules/organization/**` (~2,900 LOC) | Reserved list becomes product seed |
| No `ownerId`; membership row; exactly one owner | COPY + ADD | organization + `organization-user/**` (~3,268 LOC) | TN-DAT-3: partial unique (at-most-one) + deferred constraint trigger (at-least-one) + org-row lock; concurrent-transfer proof ADD |
| Member types owner/managed/portal; per-org username; removed never deleted | COPY (proposed §14.4/5) | organization-user | Generic SaaS types; subset use allowed |
| Organization-scoped user: specific user for only one organization, username sign-in in org | ENHANCE | organization-user + auth identity | TN-DAT-8; single binding home = auth `scoped_organization_id`, enforced auth+service side, conversion audited |
| Branches as optional module (enable/ignore, zero cost unused) | ADD (proposed §14.9) | books org-structure is product-side; branch concept only | TN-BRN-*; not org-structure (§14.12 out) |
| `access:mode` in generic registry | COPY (proposed §14.7) | contracts modes/role | TN-REG-7; modes are product data |
| Invitations: tokenHash, 7d TTL, roleId required | COPY | `organization-invitation/**` (~2,307 LOC) | TN-DAT-5 |
| Roles `orgId NULL` = system; `role_permissions` text typed from registry | COPY | role module schema | TN-DAT-6/7 |
| Assignment same-org enforcement | COPY + ADD | role/organization-user schema | TN-DAT-6: assignment `organization_id` + composite FK to membership + trigger admitting same-org or NULL-org system roles + immutable role/membership org; DB-level IDOR backstop |
| Escalation guard `grantsAll` | COPY | role module | TN-SVC-4; negative tests ADD |
| Custom roles entitlement-gated (`feature.custom_roles`), admin-editable per plan | COPY | role + billing/entitlements modules | Through entitlements port (TN-PRT-4) |
| Org creation tx + `seedDefaults` hook | COPY | organization module | Product data injected (TN-SVC-1) |
| Limits via entitlement checks | ENHANCE | scattered checks in books | One port, explicit unlimited (TN-PRT-4) |
| Isolation: service `org_id` + composite FKs | COPY | whole server | First layer, kept (TN-SEC-1) |
| Row Level Security: policies + transaction-local org context, fail-closed | ADD — named improvement over books (proposed §14.3 MUST) | books: RLS opt-in, never applied, neon-http could not carry session state | TN-RLS-*; binds driver ruling #129/#165 evidence; DB-level conformance proof |
| Admin data: plans/entitlements/business-applications/app-types/platform_settings/module-overrides | COPY pattern | `admin/**`, billing modules | Shipped default + override + fallback (TN-ADM-3) |
| Assignment presents plan grants (derived) | COPY | admin/role UI contracts | TN-ADM-1 |
| Auth-shaped package: factory, ports, contracts/drizzle/hono/testing | ADD | platform `packages/auth/**` | TN-PUR-4; no books equivalent shape |
| Memory store + shared port suite | ADD | auth `./testing` precedent | TN-PRT-1 |
| Error codes/message keys in contracts | ENHANCE | books inline messages | TN-ERR-1, no translations in package |
| POS PIN, org-structure/departments | DELETE from kernel (proposed §14.11/12 out) | books modules | Product-owned |
| Geo/currency/timezone reference data | DELETE from kernel → separate `@avuny/geo` package (proposed §14.10/13) | books geo/currency tables | Tenant uses via port/reference only (TN-PRT-6); geo package is its own docs-first lane |
| Books HTTP module layout (controller/service/repo per module) | DELETE shape | `apps/server/src/api/modules/*` | Auth factory/ports shape replaces it; behaviour copied, layout not |

## Slices

Gate G0 — Khaled approves the complete SPEC. Already
approved by `khni` decision 8 (https://github.com/avuny/platform/issues/420#issuecomment-8253385924):
one `@avuny/tenant` boundary, D-0007 amendment (in this
PR), #56/#57 reconciliation (criteria map below). Still
unresolved at G0: SPEC §14.2–§14.15, including D-0010 /
`.agents/rules/35-configuration.md` system-role override
model. No production code before complete G0 approval. Schema gate G1 — Khaled
approves §6 data model incl. RLS policy shape (§6.6),
optional branches (§6.5) and organization-scoped users
(TN-DAT-8) before any table definition. Driver ruling
#129 must satisfy TN-RLS-4 (transaction-local context);
if it cannot, that is a Gate G1 blocker named to Khaled,
not a silent RLS waiver.

- S0 Characterisation: pin evaluator, resolver, seed-sync
  and escalation semantics from books with tests against
  extracted fixtures (auth S0 precedent). No package code
  beyond test fixtures. Exit: semantics documented as
  executable cases mapped to TN ids.
- S1 Registry core: register-module types, validation,
  derivation (catalog, events, sidebar), core modules.
  Pure, no DB. Consumer: erp register module compiles
  against it. Exit: TN-REG-* tests green.
- S2 Schema + store port + RLS: drizzle table definitions
  (`tenant_` prefix), RLS policies shipped beside tables,
  app/seed DB roles, transaction-local context in the
  store port, memory store, drizzle store, port suite
  both pass. Gated on G1 + driver ruling #129. Exit:
  TN-DAT-* + TN-RLS-* proofs on real Postgres, incl.
  foreign rows invisible/unwritable with service filter
  omitted and no-context fail-closed.
- S3 Service: organizations (code subdomain resolution),
  memberships, organization-scoped users (create/bind/
  disable/convert via auth port), invitations (general
  identifier; product UI email-only first), ownership,
  roles, assignment, checker, seed sync, `access:mode`
  evaluation. Exit: TN-SVC-* + TN-DAT-8 + TN-SEC-*
  negative suites green.
- S4 Hono routes + middleware: route factory,
  `requirePermission`, tenant context, OpenAPI shapes,
  error mapping. Exit: TN-RTE-* + IDOR suite over HTTP.
- S5 Consumer proof in erp: erp register module + seeds +
  composition root (geo port if erp uses `@avuny/geo`);
  Party slice consumes org context (create org → invite →
  assign → Party list/detail/create permission-gated,
  RLS policies applied in erp migrations). Exit: staging
  proof per SPEC §12.7; first reuse evidence.
- S5b Optional branches: branch module behind enablement
  declaration, erp enables (branch-scoped membership),
  a disabled consumer proves zero tables/routes/
  permissions. Exit: TN-BRN-* both states proven. May run
  after S5; never blocks a product that ignores branches.
- S6 Admin configuration: plan/feature/limit presentation
  over derived catalog, custom-role editing, override
  fallback. Exit: TN-ADM-* incl. never-blocks-signup proof.
- S7 Second-consumer proof (workout or next product):
  seeds + register module only; any kernel change needed
  is a named divergence. Exit: scaffolding time measured
  against TN-PUR-2 target.

Each slice: own issue/branch/PR vs dev, exact-head review,
evidence quoted per TN id, PROGRESS.md updated in the PR.
Entitlements register precedent is consumed, not
duplicated (boundary: SPEC TN-REG-9).

## #56 / #57 reconciliation (owner decision 8)

Reconciled, not closed: #56 and #57 stay open until the
merged amendment + Gate G0 outcome supersede them with
evidence; no separate `@avuny/tenancy` / `@avuny/rbac`
work may start. Every source criterion lands here:

| Source criterion | Lands in tenant package as |
|---|---|
| #56 migrate org/membership/invitation/workspace-context used-only, `./drizzle` tables (D-0006) | SPEC §6 data model + slices S2–S3; workspace/branch = optional module §6.5 (proposed §14.9) |
| #56 erp seeds: reserved codes, member policy, POS PIN stays erp | Seed/config classification §11 (D-0010, unresolved §14.15); POS PIN out (proposed §14.11) |
| #56 auth S7 #16 + erp core #53 consume | Consumer proof §12–§13, slices S5/S7; scaffolding checklist |
| #56 proof: invite-accept/ownership/removal/re-invite characterisation, seed idempotent, unit+integration real Postgres, 033 schema review | Conformance §13 by TN id; characterisation-first S0; schema gate G1 + dual review |
| #57 evaluator/resolver/seed-sync used-only, role tables | SPEC §7.4 evaluator/resolver, §6.4 role tables, TN-SVC-6 seed sync |
| #57 erp permission catalog + system roles as product seed; workout catalog proves reuse | Registry contract §5 (TN-REG-9 boundary); second-consumer proof S7 |
| #57 proof: deny-wins/wildcards/resource-id, seed deletes dead grants keeps custom roles, cache invalidation, 033 permissions review | Conformance §13 (TN-SVC-3/5/6); dual review, permissions sensitive tier |

## Risks

- D-0007 amendment (§14.1 approved one package) is in
  this PR; until it merges, #56/#57 still point at the
  old split — reconciled by comment, closed only on
  merged evidence.
- Schema lock-in: kernel table change obliges migration in
  every consumer (D-0006). G1 exists for this reason.
- Cache vs immediacy: statement TTL must never delay
  removal/unassignment (TN-SVC-5); test the boundary.
- Registry drift: product declares action, route forgets
  middleware. Mitigate: route factory binds action facet;
  lint/CI check that tenant routes declare an action.
- Admin override power: proposed D-0010 model (immutable
  definition, override layer/clone; unresolved §14.15); override layer and
  config import remain privilege-escalation surfaces,
  TN-SEC-5 applies to admin paths too.
- RLS context leakage: pooled connections + session-level
  state would leak tenant context; transaction-local only
  (TN-RLS-1), proven under pool reuse in S2.
- Organization-scoped identity escape: binding checked in
  one layer only; TN-SEC-8 requires auth + service both.
- Books divergence: books keeps evolving; pin evidence to
  `a5915c8fb`, re-audit at each slice start, log divergences.
- Scope creep into entitlements/billing/admin UI: ports
  only; anything else is a named divergence for Khaled.
