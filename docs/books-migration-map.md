# Books → platform migration map

Dated 2026-12-22. Owner direction (Khaled, 2026-12-22 16:36
EET): books holds a lot to migrate to platform, make reusable,
and enhance. This map inventories books against platform's
current state and sequences the work. It is a map, not approval
to start everything: Ready WIP stays 6, one active issue per
agent, and each train still needs its own issue, characterisation
where behaviour matters, and exact-head review.

Sources measured 2026-12-22: books `dev` tree (12 packages,
76 server modules under `apps/server/src/api/modules`, ~55 web
feature modules, 81 contract areas) and platform `dev`
`7439407`. Counts are orientation, not scope promises; every
train re-measures used-only scope before code.

## Standing migration rules (apply to every train)

- Books-first, clean version, never worse (D-0005): analyse
  books code and evolution, reuse the proven choice, invent
  only as a named approved divergence.
- Used-only: migrate only functions/types actually used in
  books; unused is abandoned and named with usage evidence.
- Kebab-case filenames universally; symbols unchanged unless
  the divergence is named.
- File-by-file comparison against the books original, both
  directions; zero unnamed divergences (package.json shape,
  scripts, pinned versions, exports included).
- Contracts carry codes and message keys only; translations
  live in i18n/intl catalogues with parity. No per-language
  `*_ar`/`*_en` columns — scalable translations pattern.
- Two-layer theme: ui packages own role names and components,
  per-app `global.css` owns values; dark and light both
  first-class, EN/AR RTL, no raw hex or fontSize outside theme
  files (lint-enforced); px from the token scale, review-enforced
  until a scoped lint rule exists; no Arabic letter-spacing.
- Headless features: shared view models/controllers, surface
  markup (web-ui/mobile-ui mirror names and props), thin
  hosts, list state in URL, features never navigate.
- Shared-schema pattern (D-0006): a shared package defines its
  tables once; each product re-exports into its own database
  from its own db package. Product schema/migrations stay
  product-specific.
- Enhancement is allowed only where it is demonstrably better
  and named: dead code dropped, duplication collapsed,
  boundaries enforced by lint, tests added where books had
  none. "Cleaner" without evidence is invention.

## Already on platform (do not re-migrate)

| Books unit | Platform home | State 2026-12-22 |
| --- | --- | --- |
| `packages/zod` | `packages/zod` | merged |
| `packages/utils` (used subset) | `packages/utils` | merged, kebab-renamed |
| `packages/logger` | `packages/logger` | merged (#43) |
| `packages/i18n` locale kernel | `packages/i18n` | merged |
| `packages/contracts` errors/common kernel | `packages/contracts` | merged; domain areas not yet |
| `packages/eslint-config` | `packages/lint-config` | stub + boundaries; alignment train owed |
| `packages/typescript-config` | `packages/tsconfig` | stub; alignment train owed |
| auth/otp/users/audit behaviour | `packages/auth` | S0 characterised, S1 in PR #26, S2–S7 issues #11–#16 |
| `packages/ui` | `packages/web-ui` + `packages/mobile-ui` | issue #35, in progress (030) |
| theme roles | `packages/ui-tokens` | issue #38, in progress (021) |
| `packages/hono` | `packages/hono` | issue #18, in progress (020), logger unblocked it |

## Universal reusable packages (migrate once, both products)

Ordered by dependency and unblocking value.

1. **hono completion** (#18, 020): OpenAPI router, result
   handling, middlewares, log creation. Enhancement: boundary
   lint so routes cannot bypass `createRoute`; generated
   OpenAPI document as constant bytes (books #1641 lesson).
2. **db-tools** (from `packages/db` client, connection-retry,
   timing, migration-journal guard): universal tooling only;
   schema stays per product. Enhancement: journal guard and
   ledger check as a reusable CI step, so the books v0.11.0
   ledger failure class cannot recur silently.
3. **api-client + headless feature kit** (from books web
   orval generation, `*-api` wrappers, `use-api-form`,
   `api-error`, cursor combobox, list-state hooks):
   generated client never hand-written, query-key prefix
   invalidation, messageKey error mapping, error boundaries.
   Enhancement: codegen drift check in CI (books had five
   generators and 35 boundary leaks).
4. **entitlements kernel** (from `packages/entitlements`,
   48 files): plan/feature/module-switch engine, resolver,
   recompute, quota checks as universal logic; plan catalog
   and module list stay product data. Enhancement: split
   kernel from erp catalog before migrating, port interface
   first, characterise refusal behaviour.
5. **messaging + attachment ports** (from server `messaging`,
   `attachment`, email delivery events): sender port with
   capture sink (books `MESSAGE_SENDER_MODE=capture`), storage
   port, delivery-event recording. Auth OTP (S2) consumes
   messaging; erp/workout consume attachments. Enhancement:
   ports + adapters, no provider SDK in package core.
6. **sync engine** (from `packages/sync`, 20 files): outbox,
   checkpoint, conflicts, promotion — design early, build
   late. Shared-schema pattern applies. Enhancement: define
   contract and schema now so erp/workout tables are
   sync-ready; engine train only when a product needs offline.
7. **data-exchange engine** (import/export): universal
   pipeline, product mappings. Enhancement: natural-key
   import rules as data, dry-run report before write.
8. **activity / audit kernel**: identity audit already lands
   via `@avuny/auth/audit`; domain activity-log becomes a
   universal append-only package only when erp needs it —
   do not build ahead of a consumer.
9. **test-support kit** (from server `test-support`, S0 rig):
   capture sink, seed/reset helpers, characterisation harness
   shape. Enhancement: one rig pattern every migration reuses.
10. **api surface kit** (from server `access-gate`,
    `module-gate`, `entitlement-refusal`, `health`,
    `background-runner`, config validation): universal
    middlewares/jobs in the api surface, product composition
    roots wire them. Enhancement: refusal codes + message
    keys through contracts, never hard-coded prose.

## SaaS kernels: tenancy, membership, RBAC, plans, billing

Owner direction (Khaled, 2026-12-22 16:47 EET): multitenancy
(organization/tenant/space), organization user and invitation,
roles and permissions, SaaS plan/subscription/payment all carry
reusable logic with different seeds per app. Books already proves
the split; this section names it so those units are not migrated
as erp domain. Architecture decision proposed as D-0007.

What books actually has (measured 2026-12-22):

- **Tenancy**: `organizations` is the tenant; every business row
  hangs off `org_id` with composite FKs guaranteeing same-org.
  Org `code` is the subdomain label (immutable, reserved list,
  soft delete keeps it reserved), status active/suspended/closed.
  Sign-up creates no org; creation is one transaction (org +
  owner membership + billing account). Workspace/branch-context
  and app-types sit above/inside the tenant.
- **Membership + invitation**: `organization_users` types
  owner (exactly one, implicit full access, owns billing) /
  managed (staff, roles, counts to limit) / portal (external,
  no roles); per-org username, removal keeps history, re-invite
  allowed. `organization_invitations`: token hash only, pending
  unique per identifier, accept in one transaction, verified
  contact auto-link only, resend/revoke/expire lifecycle.
- **RBAC**: pure evaluator in contracts (`role/rbac.ts`):
  allow/deny statements, deny wins, wildcards, resource-id
  scoping, owner/none/member effective kinds. Permission catalog
  and module registry are code (`contracts/modules`, 1,592-line
  registry); system roles (Administrator, Viewer, HR Admin…)
  are code definitions synced idempotently into DB by
  `role.seed.ts` — stale statements deleted, custom roles kept.
  Resolver reads membership fresh, caches statements 60s with
  invalidation. Mode-access (`access:mode`) is a permission
  resource like any other.
- **Plans/subscriptions/entitlements**: `packages/entitlements`
  is already a kernel — pure subscription state machine
  (trial/past-due grace/cancel/expire, policy injected),
  resolver + snapshot recompute, module/feature switches,
  usage counters and document quotas, plan versioning/diff/
  propagation. Catalog sync takes the catalog as input and
  names no product module; admin-owned display columns are
  never overwritten by seed sync. System plans Free/Pro/Max/
  Legacy and module/feature/limit keys are books catalog data.
- **Billing/payment**: provider port (`BillingProvider`:
  checkout, cancel, refund with idempotency, webhook parse over
  raw body → normalized events) with Paymob, Stripe, bank
  transfer and fake adapters; invoices/payments/provider-events
  ledger unique per provider event. Gateway SDKs stay in
  adapters, never in the state machine.

Reusable kernels to build (logic once, seeds per product):

1. **`@avuny/tenancy`** — organization, membership, invitation
   tables (`/drizzle`, D-0006), creation/switcher/ownership-
   transfer/invite-accept services, tenant-context resolution
   (subdomain or switcher), org status gates. Product seeds:
   reserved codes, member-type policy (portal on/off, POS PIN
   is erp), default currency/timezone policy, workspace/space
   layer if the product has one (erp branch, workout space —
   product table referencing tenancy, never in the kernel).
   Auth S7 (ERP members/admin, #16) consumes this; it does not
   re-implement membership inside auth.
2. **`@avuny/rbac`** — statement evaluator, resolver + cache
   invalidation, role/assignment tables (`/drizzle`), system-
   role seed sync engine, permission-check middleware shape.
   Product seed: permission catalog (resources/actions per
   module), system-role definitions, mode list. Erp catalog is
   large; workout catalog is small (coach/member/admin) — same
   engine, different data. Catalog is code in the product
   contracts package, validated against the registry at seed
   and in CI; removing a resource deletes dead grants.
3. **`@avuny/entitlements`** — as mapped above (#51): state
   machine, resolver, recompute, switches, quotas, plan
   versioning. Product seed: module/feature/limit catalog,
   plan definitions and prices, trial/grace policy values.
4. **`@avuny/billing`** — invoice/payment/provider-event
   tables (`/drizzle`), checkout/refund/webhook application
   service over the provider port, dunning effects wiring.
   Product seed/config: provider selection and credentials
   (owner-only secrets), price→provider refs, legal/tax
   details, invoice numbering policy. Adapters (Paymob/Stripe/
   bank-transfer/fake) migrate used-only behind the port.

The register-module pattern is the centre (Khaled, 2026-12-22
16:48 EET: "look how seeds work from contracts package register
module — that is what changes per app"). Books proves it:

- **One registry file is the source.** `contracts/modules/
  registry.ts` (1,592 lines) declares every module: product
  home, actions (each `permission: true` grantable and/or
  `event: "name"` logged — independent facets), sidebar spec,
  scopable flag. `product-modules.ts` declares the commercial
  units (dependsOn/softDependsOn, switchable, defaultOn,
  showLocked). Everything else is derived, never maintained
  twice: permission catalog + typed `PermissionKey` (only
  valid action:resource pairs compile), activity-log actions,
  sidebar tree, entitlement module catalog, system-role
  derivations (HR roles derive from `hr_*` product modules).
  Load-time guards: dependency cycle or module without product
  home fails typecheck/build/tests.
- **Storage is plain text typed from the registry**, so adding/
  renaming/removing a module or action needs no migration —
  the seed makes the DB match the file. Labels are read from
  code at request time, not stored (platform: message keys +
  i18n catalogues, same principle). Removing an action deletes
  its grants from every role at next seed; audit history keeps
  old strings forever, so shipped events are never renamed.
- **Seed sync semantics differ per catalog, deliberately:**
  system roles exact-sync (statements made exactly the code
  definition, stale deleted, roles never deleted, names are
  identity); entitlement catalog structural-sync (admin-owned
  label/icon/sort never overwritten, removed keys deactivated);
  system plans insert-only starter data (admin app owns plans
  after first seed, existing rows never changed); sidebar
  fully derived. One deploy command (`seed.ts`) runs all,
  idempotent, order documented where it matters, each returns
  a summary. Validation before write: seed definitions checked
  against the registry, invalid statement aborts with reason.

Platform shape: kernel engines (`@avuny/rbac`,
`@avuny/entitlements`, `@avuny/tenancy`, `@avuny/billing`)
ship the derivation + sync machinery generic over a registry
type; each product owns ONE register module in its contracts
package (`products/erp/packages/contracts/src/register/`,
workout likewise) declaring modules/actions/product-modules/
features/limits/system-roles/system-plans. That file is what
changes per app — erp's is large, workout's small, engine
identical. Adding a module to a product = one registry entry
+ seed sync; permissions, navigation, entitlements, audit
actions and role derivations follow. Registry labels become
message keys (contracts-keys rule), not inline en/ar.

Order: tenancy + RBAC before erp core slice (core references
org/member/role); entitlements kernel (#51) before billing;
billing after entitlements + messaging ports. Workout adopts
tenancy/RBAC/entitlements with its own seeds at S6, proving
reuse — if workout needs a kernel change, it is a named
divergence, not a fork.

## Product-specific: erp (books successor)

Books domain migrates as vertical slices, contracts + db
schema + api module + web feature together, in dependency
order. Each slice: characterise, migrate used-only, headless
feature, exact-head captures EN/AR × dark/light.

1. **Core**: party, unit/unit-collection/unit-conversion,
   item/item-category, warehouse/warehouse-location, tax,
   payment-account/payment-term, geo, branch-context.
   Organization/membership/role are NOT erp domain — they are
   the tenancy/RBAC kernels above with erp seeds.
2. **Inventory**: stock-movement, inventory-adjustment,
   inventory-transfer, inventory-reservation,
   inventory-costing/projection, batch.
3. **Purchasing**: purchase-order/receipt/return/shipment,
   vendor-bill, vendor-payment.
4. **Sales**: sales-order/invoice/delivery/return,
   sales-credit-note, customer-payment, pos-sale.
5. **Accounting**: journal-entry, accounting reports, expenses,
   dashboard, reports.
6. **HR**: employee, org-structure, attendance, leave,
   self-service, recruitment, training, hr-security.
7. **CRM**: lead, opportunity, campaign.
8. **Manufacturing**: bill-of-materials, assembly-order,
   assembly-cost-type.
9. **Platform-erp**: erp catalog seeds (permissions, plans,
   modules), onboarding checklist, navigation/sidebar model,
   admin. Billing/entitlement/invitation logic is kernel,
   above; only erp data and screens live here.

Contracts domain areas (81) and db schema groups (25) follow
the same order into `products/erp/packages/contracts` and
`products/erp/packages/db`; only the kernel stays universal.

## Product-specific: workout

No books domain migrates to workout. Workout consumes the
universal packages (auth, sync design, entitlements kernel,
messaging, attachment, web-ui/mobile-ui, ui-tokens) and its
own domain package. Any books pattern workout needs (e.g.
guest claim-on-signup) is designed in the universal package,
not copied from erp.

## Not yet / do not migrate as-is

- `apps/platform-server`, `apps/platform-web`, `apps/landing`,
  books `apps/mobile`: superseded by platform products;
  mine for lessons, do not port.
- `business-applications`, `app-catalog`, `platform-admin`
  contracts: books platform layer; re-decide under erp admin
  ruling before any migration.
- `migration-compat`, dummy tests, `*_ar`/`*_en` columns,
  per-language fields: abandoned by rule, named per train.
- Sync POS specifics and any module with no erp/workout
  consumer in the current version ladder: parked until a
  consumer exists; building ahead of need is sprawl.

## Proposed train order and assignments

Ready is full (6) on 2026-12-22; new issues below are queued
`prep`, promoted in this order as lanes close. Assignments are
proposals for the coordinator board, not self-claims.

| Order | Train | Proposed agent | Waits on |
| --- | --- | --- | --- |
| 1 | hono completion #18 | 020 (active) | — |
| 2 | web-ui/mobile-ui #35, ui-tokens #38 | 030, 021 (active) | — |
| 3 | auth S1 cure → S2 OTP/sign-up #11 | 013 (active) | schema gate (Khaled) |
| 4 | lint-config + tsconfig alignment | 030 next | #35 |
| 5 | db-tools package | 037 next | decisions INDEX #47 |
| 6 | api-client + headless kit | 032 next | #36 hosts, #35 |
| 7 | tenancy kernel + erp seeds (org/member/invitation) | 013 next | auth S1 merge, D-0007 |
| 8 | rbac kernel + erp permission catalog seed | 020 next | tenancy, #18 |
| 9 | entitlements kernel analysis → migration (#51) | 020 | rbac |
| 10 | messaging + attachment ports (#52) | 013 with S2 | S1 merge |
| 11 | billing kernel + provider port/adapters | 037 | entitlements, #52 |
| 12 | erp core slice (party/unit/item) contracts+db+api+web (#53) | 024 + 032 | tenancy/rbac, #35/#36 |
| 13 | sync contract + schema design (engine later, #54) | 037 | db-tools |
| 14 | data-exchange engine | unassigned | erp core |
| 15 | erp inventory → purchasing → sales → accounting slices | fleet | core slice proof |

Review split unchanged: 033 sensitive/auth/schema, 025
ordinary/docs/foundation; either merges after exact-head
review against documents + CI green, verdict evidence
checklist mandatory.
