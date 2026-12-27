# @avuny/tenant — Implementation Plan

Status: draft for Khaled's judgement (Gate G0, 2026-12-27).
Docs-only; no slice starts before SPEC approval. Spec:
`SPEC.md` (TN-xxx-n ids). Precedent: sync trio docs
(SPEC normative, plan evidence-mapped, progress tracked)
and `@avuny/auth` as the shape template.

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
| No `ownerId`; membership row; exactly one owner partial unique | COPY | organization + `organization-user/**` (~3,268 LOC) | TN-DAT-3; concurrent-transfer proof ADD |
| Member types owner/managed/portal; per-org username; removed never deleted | COPY pending §14.4/5 | organization-user | Generic-vs-erp ruling gates schema |
| Invitations: tokenHash, 7d TTL, roleId required | COPY | `organization-invitation/**` (~2,307 LOC) | TN-DAT-5 |
| Roles `orgId NULL` = system; `role_permissions` text typed from registry | COPY | role module schema | TN-DAT-6/7 |
| Assignment same-org composite FK | COPY | role/organization-user schema | DB-level IDOR backstop |
| Escalation guard `grantsAll` | COPY | role module | TN-SVC-4; negative tests ADD |
| Custom roles entitlement-gated (`feature.custom_roles`), admin-editable per plan | COPY | role + billing/entitlements modules | Through entitlements port (TN-PRT-4) |
| Org creation tx + `seedDefaults` hook | COPY | organization module | Product data injected (TN-SVC-1) |
| Limits via entitlement checks | ENHANCE | scattered checks in books | One port, explicit unlimited (TN-PRT-4) |
| Isolation: service `org_id` + composite FKs, NO RLS | COPY | whole server; RLS opt-in not applied, neon-http limit | §14.3 ruling; never overclaim |
| Admin data: plans/entitlements/business-applications/app-types/platform_settings/module-overrides | COPY pattern | `admin/**`, billing modules | Shipped default + override + fallback (TN-ADM-3) |
| Assignment presents plan grants (derived) | COPY | admin/role UI contracts | TN-ADM-1 |
| Auth-shaped package: factory, ports, contracts/drizzle/hono/testing | ADD | platform `packages/auth/**` | TN-PUR-4; no books equivalent shape |
| Memory store + shared port suite | ADD | auth `./testing` precedent | TN-PRT-1 |
| Error codes/message keys in contracts | ENHANCE | books inline messages | TN-ERR-1, no translations in package |
| `access:mode` facets, POS PIN, org-structure, geo/currency | DELETE from kernel pending §14.7/10–12 | books modules | Product-owned unless Khaled rules generic |
| Books HTTP module layout (controller/service/repo per module) | DELETE shape | `apps/server/src/api/modules/*` | Auth factory/ports shape replaces it; behaviour copied, layout not |

## Slices

Gate G0 — Khaled approves SPEC (incl. §14.1 naming/split).
No code before G0. Schema gate G1 — Khaled approves §6 data
model + §14.3/4/5/8 rulings before any table definition.

- S0 Characterisation: pin evaluator, resolver, seed-sync
  and escalation semantics from books with tests against
  extracted fixtures (auth S0 precedent). No package code
  beyond test fixtures. Exit: semantics documented as
  executable cases mapped to TN ids.
- S1 Registry core: register-module types, validation,
  derivation (catalog, events, sidebar), core modules.
  Pure, no DB. Consumer: erp register module compiles
  against it. Exit: TN-REG-* tests green.
- S2 Schema + store port: drizzle table definitions,
  memory store, drizzle store, port suite both pass.
  Gated on G1. Exit: TN-DAT-* incl. DB-level same-org and
  exactly-one-owner proofs on real Postgres.
- S3 Service: organizations, memberships, invitations,
  ownership, roles, assignment, checker, seed sync.
  Exit: TN-SVC-* + TN-SEC-* negative suites green.
- S4 Hono routes + middleware: route factory,
  `requirePermission`, tenant context, OpenAPI shapes,
  error mapping. Exit: TN-RTE-* + IDOR suite over HTTP.
- S5 Consumer proof in erp: erp register module + seeds +
  composition root; Party slice consumes org context
  (create org → invite → assign → Party list/detail/create
  permission-gated). Exit: staging proof per SPEC §12.7;
  this is the reuse claim's first evidence.
- S6 Admin configuration: plan/feature/limit presentation
  over derived catalog, custom-role editing, override
  fallback. Exit: TN-ADM-* incl. never-blocks-signup proof.
- S7 Second-consumer proof (workout or next product):
  seeds + register module only; any kernel change needed
  is a named divergence. Exit: scaffolding time measured
  against TN-PUR-2 target.

Each slice: own issue/branch/PR vs dev, exact-head review,
evidence quoted per TN id, PROGRESS.md updated in the PR.
Issues #56 (tenancy) and #57 (rbac) fold into this plan or
are superseded per §14.1 ruling; #138 programme references
updated. Entitlements register precedent is consumed, not
duplicated.

## Risks

- Naming/split ruling (§14.1) changes package count and
  D-0007; deciding late reworks imports everywhere. G0 first.
- Schema lock-in: kernel table change obliges migration in
  every consumer (D-0006). G1 exists for this reason.
- Cache vs immediacy: statement TTL must never delay
  removal/unassignment (TN-SVC-5); test the boundary.
- Registry drift: product declares action, route forgets
  middleware. Mitigate: route factory binds action facet;
  lint/CI check that tenant routes declare an action.
- Admin override power: overrides are a privilege-escalation
  surface; TN-SEC-5 applies to admin paths too.
- Books divergence: books keeps evolving; pin evidence to
  `a5915c8fb`, re-audit at each slice start, log divergences.
- Scope creep into entitlements/billing/admin UI: ports
  only; anything else is a named divergence for Khaled.
