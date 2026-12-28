# Books — Repository Analysis

| | |
|---|---|
| Repository | `avuny/books` |
| Commit read | `a5915c8fb0df00975483138aba51c1e7e4ea9025` — `release: v0.11.0 (dev to main)`, 2026-12-20 |
| Method | Cloned at that commit and read from source. Every behavioural claim below carries a `file:line`. Nothing in this document comes from the decision report, the v2.2 plan or another agent's summary. |
| Scope | The repository as it exists, not as planned. Analysis only: no sequencing, no priorities, no recommendations about order. |

Where a count is given it is a line count over `*.ts`/`*.tsx` excluding `node_modules` and `dist`, and test lines are counted separately so a large test suite cannot pass for a large feature.


## 1. What books is

A pnpm/turbo monorepo (`package.json`, `pnpm-workspace.yaml`) with six apps and twelve packages. It is one ERP product, live, plus a platform-admin product, plus the beginnings of a SaaS layer that is real code with a small surface.

### 1.1 Apps

| App | Package | Lines | Tests | What it actually is |
|---|---|---|---|---|
| `apps/server` | `@avuny/books-server` | 306,569 | 96,911 | Hono API on Cloudflare Workers (`apps/server/wrangler.jsonc`, worker `hono-worker-api`). 78 module directories under `src/api/modules`, 71 route tables mounted in `src/api/routes.ts`. |
| `apps/web` | `@avuny/books-web` | 232,625 | 21,849 | React/Vite tenant web app (worker `avuny-books-web`). 61 feature directories under `src/features`. Talks to the API same-origin through the web worker (`apps/server/wrangler.jsonc` comment on #1591). |
| `apps/platform-server` | `@avuny/platform-server` | 37,024 | 14,424 | Second Hono API (worker `avuny-platform-api`). Operator plane: 20 modules (`src/api/modules/*`), its own auth, its own job dispatcher on a 5-minute cron (`src/index.ts:11-21`, `wrangler.jsonc` triggers). |
| `apps/platform-web` | `@avuny/platform-web` | 16,662 | 391 | Operator web app: 21 platform features (plans, subscriptions, organizations, payments, roles, audit, jobs, site publishing, seed-change requests). |
| `apps/mobile` | `@avuny/books-mobile` | 9,290 | 4,615 | Expo app, 6 features: `auth`, `dashboard`, `item`, `sales-order`, `sync`, `workspace`. A thin consumer of the same API. |
| `apps/landing` | `@avuny/landing` | 11,207 | 203 | Next.js marketing site reading a published snapshot (`src/lib/snapshot.ts`). |

### 1.2 Packages, and which are meant to be shared

| Package | Lines | Tests | Importers | Shape |
|---|---|---|---|---|
| `@avuny/contracts` | 63,404 | 18,693 | 1,995 files | Zod schemas, DTOs and pure rules for every ERP domain. Depends only on `@avuny/zod` (`packages/contracts/package.json`). Largest sub-trees: `platform-admin` 5,913, `accounting` 3,650, `tax` 3,233, `data-exchange` 2,882, `modules` 2,378, `role` 1,995. |
| `@avuny/db` | 21,415 | 0 | 609 | Drizzle schema (190 files under `src/schema`), 131 journaled migrations and 132 SQL files under `drizzle/` (the extra file is the standalone, unjournaled `rls/sync_rls.sql`), seeds, geo. |
| `@avuny/entitlements` | 6,625 | 1,580 | 129 | The SaaS domain: resolver, snapshot recompute, subscription machine, lifecycle, plans, billing adapters. The only package that is a clean domain library. |
| `@avuny/hono` | 1,356 | 568 | 789 | OpenAPI router factory, request logging, error envelope. Generic. |
| `@avuny/utils` | 797 | 222 | 981 | Result type, cursors, error response builders. Generic. |
| `@avuny/sync` | 4,847 | 1,304 | 15 | PowerSync capture/apply pipeline for the ERP document tables. Product-specific, not generic. |
| `@workspace/ui` | 19,258 | 2,318 | 1,034 | shadcn-style UI kit. Generic, but published under a different scope name than every other package (`packages/ui/package.json`), so it does not look like the family it belongs to. |
| `@avuny/zod` | 32 | 0 | 888 | Re-export of `z` from `@hono/zod-openapi` plus locale error maps (`src/index.ts`). |
| `@avuny/i18n` | 51 | 0 | 9 | The `Locale` type and two locales. |
| `@avuny/logger` | 59 | 12 | 11 | `pino` wrapper. |

Dependency direction is clean and one-way: apps → packages, `entitlements` → `contracts` + `db`, `contracts` → `zod`, `db` → drizzle only. No package imports an app, and no cycle exists between packages. The ERP-specific packages (`contracts`, `db`, `sync`) carry the ERP's shape; `hono`, `utils`, `ui`, `zod`, `i18n`, `logger` are the reusable ones.

The ERP product and the shareable parts are not separated by a boundary. `contracts` is 63k lines of ERP vocabulary (purchase orders, assemblies, POS, payroll) in the same package as `role` and `entitlement`, so any second product that wants RBAC and entitlements imports a package that is 90% ERP schemas.

## 2. What is live and load-bearing, and what is not

### 2.1 Server modules

78 directories under `apps/server/src/api/modules`. 71 appear in a route table (`src/api/routes.ts`, 71 `app.route()` calls). 7 do not:

| Directory | Lines | Files | Production callers | Reading |
|---|---|---|---|---|
| `activity-log` | 607 | 9 | 85 files import it | Live shared service, no routes of its own |
| `hr-security` | 956 | 8 | 15 files | Live shared service (HR scope resolver, sensitive-read audit) |
| `shared` | 496 | 10 | used by many modules | Shared helpers |
| `messaging` | 515 | 5 | 3 files | Live, small |
| `inventory-projection` | 124 | 2 | 10 files | Live helper |
| `inventory-reservation` | 441 | 1 | 5 files | Live helper |
| `audit` | 84 | 4 | **0 files** | Dead shell: `core/` and `shell/` with no importer and no route |

So of 78 module directories, exactly one (`audit`, 84 lines) has zero callers. The rest of the code is reachable. The "dead code" story about books is not true at module granularity; it is true of individual features inside modules (see 2.4).

### 2.2 The operator plane is real, and it is duplicated

`apps/platform-server` is 37,024 lines with 41 integration tests and 60 unit tests, its own auth (`src/api/modules/platform-auth`), its own permission inventory (`platform-role`), its own audit table and its own job dispatcher. `apps/platform-web` is 16,662 lines across 21 features. This is the operator plane the plan describes as future work: it already exists.

In parallel, the tenant API carries its own operator surface: `apps/server/src/api/modules/admin` (1,742 lines) mounted at `/admin` (`apps/server/src/api/routes.ts:188`), gated by `users.platform_role` (`packages/db/src/schema/user/users.ts:29`, values `user`/`support`/`admin`) through `requireRole` (`modules/admin/shell/require-role.middleware.ts:11-26`). It can suspend any user across every tenant, revoke their sessions and read cross-tenant metrics (`modules/admin/hono-routes/user-actions.route.ts`).

Two operator identity models therefore exist at once: `platform_admins` (separate table, mandatory TOTP, `packages/db/src/schema/platform/admins.ts`) and a column on the tenant `users` row. The weaker one lives inside the tenant API.

### 2.3 Deployment reality

`deploy.yml` deploys books API and web unconditionally, and the platform API and web behind the repository variable `PLATFORM_DEPLOY_ENABLED` (`.github/workflows/deploy.yml:140-150, 277-295`). `apps/platform-server/wrangler.jsonc` still says "SCAFFOLD: not deployed yet and not wired into .github/workflows/deploy.yml", which is now stale: the workflow has the steps. Whether the variable is true is not visible from the repository.

Books is the product that is live. The platform plane is deployable and wired; its live status depends on a repo variable this analysis cannot read.

### 2.4 Where the counts do and do not mean anything

- 142 `*.int.test.ts` and 384 `*.spec.ts`/`*.test.ts` in `apps/server/src`: the integration tests run against real Postgres (`docker compose -f apps/server/docker-compose.test.yml`, `package.json` `test:int`).
- `packages/entitlements`: 14 test files, 1,580 lines, all unit tests against pure functions and fakes. No integration test inside the package; its Postgres coverage lives in `apps/server/src/api/*.int.test.ts` (`subscription-lifecycle.int.test.ts`, `plan-propagation.int.test.ts`, `entitlement.recompute.int.test.ts`, `provider-events.int.test.ts`).
- The ERP modules are large and tested at the edges: `sales-order` 3,816 lines, `purchase-order` 3,269, `data-exchange` 14,181 with 161 files. Size here is breadth of ERP feature, not depth of any one kernel.

## 3. The four SaaS areas as they exist

### 3.1 Tenancy

**Shape.** One organization is one tenant and one legal entity. `organizations` carries `code` (the subdomain label), `status`, `default_currency`, `timezone`, `trial_used_at` (`packages/db/src/schema/organization/organizations.ts:75-95`). Membership is a row per user per org in `organization_users` with `type` in `owner | managed | portal` (`organizations.ts:27-31, 157-175`) and a per-org `username`. Roles attach to the membership, not the user (`organization_user_roles`, `access-control/role.ts:121-140`), so the same person can be Cashier in one org and Viewer in another.

**Size.** `organization` 2,796 lines, `organization-user` 5,043, `organization-invitation` 3,503, `org-structure` 8,483, `organization-feature` 287, `organization-module` 506; contracts `organization` 242, `organization-user` 371, `organization-invitation` 196, `org-structure` 1,166.

**Isolation is service-level only.** Every query filters `org_id` in application code. There is no row-level security: the only RLS artifact is `packages/db/drizzle/rls/sync_rls.sql`, whose own header says it is "OPT-IN ONLY. NOT applied by any migration, NOT in the journal, and NOT protection for sync today" (`sync_rls.sql:1-24`). Only one migration file mentions row-level security at all (`drizzle/0015_breezy_the_twelve.sql`), and no migration enables a policy. The repo is honest about this; the consequence is that a single forgotten `org_id` predicate is a cross-tenant read, with nothing underneath to catch it.

**Design decisions a second product inherits:**
1. Org = legal entity = tenant. A gym chain with separate legal entities needs separate orgs; a gym with one legal entity and several sites needs branches (`org-structure`), not orgs.
2. `code` is both the public identifier and the DNS subdomain label, and is documented immutable (`organizations.ts:79`), enforced by no trigger (see 4.3).
3. Rows are never hard-deleted; offboarding is `is_active = false` (`organizations.ts:157-175`, comment "the row is never deleted").
4. Owners need no role rows: `EffectivePermissions` has an `owner` case with implicit full access (`packages/contracts/src/role/rbac.ts:89-109`).
5. `portal` members exist as a type but resolve to `kind: "none"` for permissions (`rbac.ts:92`), so a portal user can never hold a permission. The only portal surface built is HR self-service (`apps/server/src/api/modules/self-service/hono-routes/*`: `/organizations/{orgId}/hr/me/*`).

### 3.2 RBAC and the register

**Shape.** Statements are `(effect, resource, action, resourceId)` with `*` wildcards; deny wins; a scoped statement only answers a check for that id; a collection check needs `*` (`packages/contracts/src/role/rbac.ts:42-62`). `grantsAll(actor, granted)` is the escalation guard: every ALLOW in the granted set must itself be allowed for the actor, with wildcards compared literally (`rbac.ts:134-149`). The evaluator is pure and shared by server and web (sidebar visibility), 149 lines, tested by `role.rbac.spec.ts` (135 lines) and `mode-access.test.ts`.

**Size.** `apps/server/src/api/modules/role` 4,461 lines (service 538, repository 400, specs ~1,000); `packages/contracts/src/role` 1,995.

**The register** is the mode catalog: the set of mode ids an organization's assigned application publishes, plus retired ids its grants still carry (`role.service.ts:104-136`, `#1192`, `#1402`). It gates what a statement may name. A failed catalog read falls back to the build's registry with a warning rather than refusing every save (`role.service.ts:111-119`).

**What the tests prove.** `role.rbac.spec.ts` proves the evaluator: deny-wins, wildcard literalness, scoped ids, `grantsAll` refusing `*:*` to a manager who does not hold it (lines 84-107). `role.service.spec.ts` (637 lines) proves service rules against a fake repository. `role.mode-access.spec.ts` and `role.mode-access.backfill.int.test.ts` prove mode scoping. Nothing tests create or update for escalation, because neither path calls the guard (4.2).

**Design decisions baked in:** system roles have `org_id IS NULL` and are read-only (`role.service.ts:325-329`); custom roles are behind the `customRoles` feature (`role.service.ts:269-275`); role edits invalidate the resolver for holders immediately (`role.service.ts:374`); the guard lives on assignment, not on definition.

### 3.3 Entitlements

**Shape.** A pure resolver turns inputs (plan entitlements, add-ons, unexpired overrides, module switches, previous state) into a stored snapshot per org (`resolver.ts:202-271`). Modules resolve to `enabled | locked | off | winding_down | blocked_by_dependency` with a topological dependency order (`resolver.ts:150-234`). Features resolve to `enabled | off | frozen | locked` (`resolver.ts:243-259`). Limits are numbers with `-1` meaning unlimited, except storage and attachment caps, which are finite-only and fail to 0 (`port.ts:56-67`, `contracts/entitlement/finite-limits.ts`). A port reads the stored snapshot so the API, the sidebar and the admin app agree (`port.ts:97-114`). Recompute, plan versioning, plan diff, catalog sync, usage counters, document quota, trial and new-org defaults are separate modules in the same package.

**Size.** 6,625 lines total, 1,580 of them tests: `resolver` 271, `recompute` 413, `plan-version` 440, `subscription-machine` 279, `subscription-start` 250, `subscription-admin` 231, `document-quota` 154, `module-switch` 156, `catalog-sync` 171, `plan-propagation` 164, `subscription-sweep` 118.

**Enforcement in the tenant API** is three middlewares plus service-level checks:
- Access state: `access-gate.ts:51-64` classifies writes by path and refuses with `SUBSCRIPTION_ACCESS_RESTRICTED` when `accessState === "restricted"`.
- Modules: `module-gate.ts:23-73` maps 46 route groups to product modules; `SHARED_ROUTE_GROUPS` (lines 85-96) records where the path cannot say which suite applies and the service must decide, and a unit test fails a new multi-suite group until it is listed.
- Features: `feature-gates.ts` gates second-warehouse creation on `feature.multi_warehouse`.
- Limits: `limit.users` is enforced for member activation and creation through `organization-user/limits.ts:10-29`.

**What the tests prove.** Integration tests against Postgres cover feature gates, module gates, access gate, entitlement recompute, plan propagation, plan versioning, subscription lifecycle, start, sweep and admin (`apps/server/src/api/*.int.test.ts`). They prove the gates refuse when the snapshot says no. They do not prove what happens when the snapshot read fails (see 4.6).

**Design decisions baked in:** the snapshot is the single source of truth and is stored, not computed per request; a missing module key is `unknown_key` and not effective (`port.ts:29-30`); wind-down is a state, so turning a module off does not delete access to open documents (`resolver.ts:224-227`); `core` is not switchable (`resolver.ts:214-220`).

### 3.4 Billing

**Shape.** Invoices are the unit of payment. A plan purchase issues an invoice for the active price for the chosen currency and interval (`billing/checkout.ts:47-112`); the plan is activated when the invoice is paid (`checkout.ts:120-169`), which starts or replaces the live subscription and sends `payment_succeeded` with the invoice period. Payments are rows against an invoice with an idempotency key (`billing/invoices.ts:181-210`). Gateway callbacks are normalized into a `ProviderEvent` (`billing/provider-port.ts:9-36`), recorded in a ledger unique on `(provider, eventId)` before any effect (`billing/provider-events.ts:54-84`), then applied. Gateways are data-selected by country and currency from `payment_providers` (`provider-port.ts:98-138`). Adapters shipped: Stripe, Paymob, fake, plus manual bank transfer (`billing/bank-transfer.ts`).

**Size.** `packages/entitlements/src/billing` 2,063 lines (invoices 352, paymob 197, provider-events 187, stripe 149, checkout 170, provider-port 139, provider-failure 62, fake 83, gateway-checkout 84, gateway-factory 90, registry 15, bank-transfer 20, legal-details 18). The tenant-side `billing` module is a 430-line service (`apps/server/src/api/modules/billing/billing.service.ts`). The webhook route is in the platform API: `apps/platform-server/src/api/modules/payment-webhook/webhook.routes.ts:24-54`, public by design, signature-verified in the adapter.

**What the tests prove.** `provider-events.int.test.ts`, `billing.gateway.int.test.ts`, `billing.transfer.int.test.ts`, `invoices.int.test.ts`, plus adapter unit tests with HMAC fixtures (`paymob-gateway.test.ts` builds a real signature). They prove the ledger is idempotent, that a duplicate event has no effect, that a failed payment leaves the invoice open, and that a paid invoice activates the plan. They do not test an amount that differs from the invoice (4.1).

**Design decisions baked in:** only one live subscription per org (`subscriptions_org_live_uidx`, `schema/billing/subscriptions.ts:84-87`); a subscription row is never revived from `canceled`/`expired` (`subscription-machine.ts:106-107`); grace length is policy, not a constant (`subscription-machine.ts:31-34`); provider failure text is third-party input and is bounded and redacted before storage (`billing/provider-failure.ts`, `invoices.ts:327-328`).

**What is absent, structurally:** recurring charging. No adapter sets `providerSubscriptionRef` (`provider-port.ts:29` is the only producer shape, and neither `stripe-gateway.ts` nor `paymob-gateway.ts` ever sets it), `cancel()` is a no-op in both adapters (`stripe-gateway.ts:86-88`, `paymob-gateway.ts:153-155`), and refunds throw (`stripe-gateway.ts:89-91`, `paymob-gateway.ts:156-158`). The subscription state machine and its lifecycle sweep exist and run (`platform-job.jobs.ts:21-40`), but the only thing that can move a subscription to `active` is a paid one-off invoice.

## 4. Where books is unsafe

Read this section as behaviour verified in the code at the commit named above. The first three were known; each is confirmed here with the line that proves it. The rest were found while reading.

### 4.1 A signed webhook for any amount settles the invoice in full

`apply()` finds the payment by provider reference and nothing else: `provider-events.ts:96-104` selects `payments.id` by `(provider, providerRef)`. It never reads `event.amountMinor` or `event.currency`, both of which the event carries (`provider-port.ts:14-15`) and both of which the adapters parse from the provider payload (Stripe `amount_total`/`currency` at `stripe-gateway.ts:126,134`; Paymob `amount_cents`/`currency` at `paymob-gateway.ts:187`).

`confirmPayment` then settles with the payment's own amount, which was set at submission time to the invoice remainder: `invoices.ts:200` (`amountMinor: input.amountMinor ?? inv.totalMinor - inv.amountPaidMinor`). Line 268 adds that amount to `amountPaidMinor`; line 269 marks the invoice paid when `paid >= totalMinor`. So a $1 payment against a $500 invoice records $500 paid.

The currency check is a tautology: `invoices.ts:256-257` compares `p.currency` to `inv.currency`, and `p.currency` was copied from `inv.currency` at creation (`invoices.ts:201`). It can never fire for a payment created through `submitPayment`.

Effect: `activatePaidInvoice` (`checkout.ts:120-169`) then assigns the plan and transitions the subscription, so underpayment buys a full plan. The data needed to refuse it is already authenticated by the signature and then discarded.

### 4.2 A member with `update:role` promotes themselves to full admin

The escalation guard is called in exactly one place: `setMemberRoles`, `role.service.ts:464-476` (`grantsAll` at line 469, refusal at 473). It is not called in `create` (`role.service.ts:269-303`) or `update` (`role.service.ts:308-395`). `update` replaces the role's statements wholesale (`role.service.ts:371`) and immediately invalidates the resolver for everyone holding the role (`role.service.ts:374`).

So a managed member who holds `update:role` (route `update-role.route.ts`, `requirePermission("update:role")`) and already holds a custom role can rewrite that role to `allow *:*` and, on the next request, resolve as a full admin. No assignment happens, so the assignment guard never runs. The self-change check in `setMemberRoles` (`selfChange` at line 467) does not help: the member is not changing their roles, they are changing what their roles say.

Scope, precisely: this needs a custom role already held plus `update:role`. An owner is unaffected (owners bypass permissions anyway). It is not "any member off the street"; it is a tenant admin escalating to full admin inside their own tenant, and any member granted `update:role` escalating to everything in that tenant.

### 4.3 Three schema comments claim triggers that no migration creates

Migrations contain four `CREATE TRIGGER` statements in total, all for the platform audit table (`drizzle/0035_platform_identity.sql:119,123`, `drizzle/0036_platform_audit_truncate_guard.sql:3`, `drizzle/0084_platform_audit_truncate_guard_restore.sql:9`). Nothing else is enforced in the database. Three schema comments claim otherwise:

| Claim | Where | Reality |
|---|---|---|
| `code` "immutable (trigger)" | `schema/organization/organizations.ts:79` | No trigger. Immutability is only whatever the update service does. |
| member `type` "immutable (trigger); use ownership transfer flow" | `organizations.ts:164` | No trigger. A direct update to `organization_users.type` moves a member between `managed` and `owner`-adjacent states with no database objection. |
| "Not expressible here (custom trigger): the member must be type 'managed', and the role must be a system role or belong to the same org" | `schema/access-control/role.ts:127-128` | No trigger. The composite FK covers org match; `managed`-only is enforced in `setMemberRoles` (`role.service.ts:447-451`) and nowhere else. `assignRole` bypasses it. |

A second product that trusts the schema comments inherits three invariants that do not exist.

### 4.4 A second escalation path: invitation roles are never checked against the inviter

`assignRole` writes member roles directly with no authorization at all (`role.service.ts:522-535`). Its only caller is invitation acceptance (`organization-invitation.service.ts:268`). Invitation creation checks only that the role exists and is visible (`organization-invitation.service.ts:325-336`) and then stores it on the invitation (line 404). There is no `grantsAll` check anywhere in that service.

So any member who can create an invitation can attach a role that grants more than they hold, and the acceptance path applies it unguarded. The repo's own document records this as a known policy inconsistency (`docs/architecture/ORGANIZATION-STAFF-AUTH.md:41`); the code confirms it.

### 4.5 Two operator identity systems, one of them inside the tenant API

`platform_admins` is a separate table with mandatory TOTP (`schema/platform/admins.ts:17-32`). In parallel, `users.platform_role` (`schema/user/users.ts:29`) authorizes the `/admin` module inside the tenant API (`routes.ts:188`, `require-role.middleware.ts:11-26`), which can suspend any user in any tenant and revoke their sessions (`modules/admin/hono-routes/user-actions.route.ts`).

Consequences: a cross-tenant operator capability ships in the tenant product's API and deployment; it has no TOTP; and its audit trail is the tenant activity log, not the platform audit table. Any second product built on the tenant API inherits a global-admin column on its user table.

### 4.6 All three entitlement gates fail open

- Access state: `access-gate.ts:93-98` catches a snapshot read failure and calls `next()`, so a restricted org writes freely if the snapshot read errors.
- Modules: `isModuleEnabled` catches and returns `true` (`module-gate.ts:133-140`), and `createModuleGate` uses it for every key (`module-gate.ts:194-209`), so a failed entitlement read enables every module.
- Features: `feature-gates.ts:65-67` catches and calls `next()`.

Each is deliberate and each is documented in a comment ("the gate must not turn them into a different error"). The effect is that entitlement enforcement is only as strong as the availability of one table read. The 0.4.0 rung in the plan is "fail-closed gates"; the code today is fail-open, and that is a behaviour change a second product inherits unless it is changed.

### 4.7 Tenant isolation has no database backstop

Covered in 3.1. The one file that would provide it says of itself that it is not applied and must not be cited as isolation (`rls/sync_rls.sql:1-24`), and it explains why: the Neon HTTP driver is stateless per query, so `SET app.org_id` cannot be carried. Every isolation guarantee in books is a code convention.

### 4.8 The seat cap is a read-then-write with no serialization

Member activation reads the cap, counts active members and writes, inside one transaction but with no lock: `organization-user.service.ts:239-252` calls `limits.getMax` then `repo.countActiveByType` (a plain `count(*)`, `organization-user.repository.ts:236-250`) then `repo.setActive`. Two concurrent activations at cap-1 both pass. `subscriptions_org_live_uidx` protects the subscription side; nothing protects the member count.

### 4.9 Gate enforcement is by URL shape

Both the access gate and the module gate match the organization id out of the request path with a regex (`access-gate.ts:33`, `module-gate.ts:98`). A route that carries the org id anywhere other than `/organizations/{uuid}/…` is outside both gates, and `matchRestrictedWrite` additionally exempts any path containing `billing` (`access-gate.ts:58`) and a list of read-effect POSTs (`access-gate.ts:36-44`). This works today because the route table follows one convention; it is not an invariant the framework enforces, and a new route with a different shape is silently ungated.

### 4.10 Refunds and recurring charges cannot happen against a real provider

`refund()` throws in both real adapters (`stripe-gateway.ts:89-91`, `paymob-gateway.ts:156-158`); only the fake gateway returns a reference (`fake-gateway.ts:59-61`). `ProviderEvent` has a `refund_succeeded` variant (`provider-port.ts:19-22`) that no adapter can produce. `cancel()` is a no-op in both. Combined with 3.4, the billing surface can take a one-off payment and cannot give it back or charge it again through the provider.

## 5. The migration surface

### 5.1 Moves as-is

| Item | Evidence |
|---|---|
| `packages/entitlements` resolver, port, recompute, plan version/diff/propagation, subscription machine, lifecycle, sweep | Pure functions over an injected DB; 14 test files; no app imports (`src/index.ts`) |
| `packages/contracts/src/role/rbac.ts` evaluator and `grantsAll` | 149 lines, pure, no I/O (`rbac.ts:11-19`) |
| `packages/contracts/src/modules` product module registry with dependency graph | Used by the resolver's topological order (`resolver.ts:150-163`) |
| `packages/contracts/src/entitlement` catalog, error codes, finite limits | Keys and limits the resolver validates against |
| `packages/db` billing and entitlement schema | `schema/billing/*`, `schema/platform/*`, `schema/access-control/*` |
| `packages/hono`, `packages/utils`, `packages/ui`, `packages/zod`, `packages/i18n`, `packages/logger` | Generic, high importer counts, no product vocabulary |
| Provider adapters as a shape | The port and normalization are sound; the implementations need 4.1 fixed |

### 5.2 Moves with a named fix

| Item | Fix required | Evidence |
|---|---|---|
| Billing event application | Compare event amount and currency to the invoice before confirming; reject short payments | 4.1 |
| Role create/update | Apply `grantsAll` to added/changed statements before write | 4.2 |
| `assignRole` and invitation role binding | Route through the same policy as `setMemberRoles`, or delete the helper | 4.4 |
| Schema invariants | Either create the three triggers or delete the three comments | 4.3 |
| Entitlement gates | Decide fail-closed per gate and implement it | 4.6 |
| Seat counting | Serialize on the org (lock or a counter row) | 4.8 |
| Operator surface | Remove `/admin` from the tenant API, or re-authorize it against `platform_admins` | 4.5 |
| Refund and cancel | Implement or remove the port methods so no caller believes they work | 4.10 |

### 5.3 Deleted with usage evidence

| Item | Evidence |
|---|---|
| `apps/server/src/api/modules/audit` (84 lines, 4 files) | Zero importers, no route table |
| The tenant `/admin` module (1,742 lines) | Duplicate of `apps/platform-server`; deleting it removes the second identity model (4.5) |
| `@avuny/sync` for a non-ERP product (4,847 lines) | PowerSync capture/apply over ERP document tables; 15 importers, all ERP |
| The 63k-line ERP contract tree from any shared package | 90% purchase/sales/inventory vocabulary |

### 5.4 Does not exist and must be built

| Item | Evidence |
|---|---|
| Recurring charge execution | No adapter sets `providerSubscriptionRef`; `cancel()` no-ops; no charging job in `platformJobRegistry` (`platform-job.jobs.ts:62-68`) |
| Proration generation | `proration` is an invoice line kind (`invoices.ts:16`) with no producer |
| Dunning beyond grace | `payment_failed` sets `past_due`; grace expiry restricts; nothing retries a charge (`subscription-machine.ts:31-34`) |
| Refunds against a provider | 4.10 |
| A customer-facing (non-staff) identity | `portal` members resolve to no permissions (`rbac.ts:92`); the only portal routes are HR self-service |
| Resource/booking/capacity entities | No such table or module exists: no `booking`, `class`, `session`, `resource` or `capacity` schema or route anywhere in the tree |

## 6. What a second product needs that books cannot give

The second product is a gym: memberships, classes, bookings, a space, recurring payments. The obstacle is not size, it is shape.

**1. Entitlements are keyed to ERP product modules.** `PRODUCT_MODULES` (`packages/contracts/src/modules/product-modules.ts:18-43`) is sales, purchasing, inventory, accounting, HR, CRM, POS. A gym's sellable units are memberships and class packs, and its plan dimensions are seats, sites and bookings per month. Reusing the resolver is right; reusing the catalog means either declaring gym capabilities as fake ERP modules or changing the registry that the resolver validates against (`resolver.ts:112-128`).

**2. "Member" already means staff.** `limit.users` counts active `managed` members (`organization-user/limits.ts:10-12`, `organization-user.service.ts:239-252`), and `organization_users` is the staff table with a per-org `username` for sign-in. A gym's members are its customers, which in books are `party` rows with no identity. Building member login means a third identity class beside staff and platform admins.

**3. The portal type exists but leads nowhere.** `portal` is a member type (`organizations.ts:27-31`) that resolves to `kind: "none"` (`rbac.ts:92`), and the only routes built for it are `/hr/me/*` (`self-service/hono-routes/*`). A member app that books a class needs a permission-bearing customer identity and a customer-scoped route tree; neither exists.

**4. Billing is invoice-and-plan, one-off.** Prices exist per plan, currency and `monthly | yearly` only (`checkout.ts:19, 62-75`). Subscriptions are one per org (`subscriptions_org_live_uidx`). Nothing charges a card twice. A gym's core revenue is a recurring per-member charge with proration on join, freeze and cancel; that is not a configuration of this billing code, it is a different billing code with the same ledger ideas.

**5. No resource model.** There is no table for a room, a class, a session, a capacity or a booking. `warehouse` and `org-structure` model stock locations and departments, not bookable capacity. Bookings also need an availability query and a no-double-book invariant, and books has no precedent for either: its concurrency work is document numbering (`invoices.ts:98-113`) and stock movement.

**6. The tenancy unit is the legal entity.** One org is one legal entity and one accounting boundary (`docs/architecture/SHARED-ERP-FOUNDATIONS.md:25`, and the schema follows it). A gym with three studios under one company is one org with branches, which `org-structure` can express; a franchise with three companies is three orgs, and then the member's membership cannot span them.

**7. The client surfaces are ERP surfaces.** 61 web features and 6 mobile features, all back-office (`apps/web/src/features`, `apps/mobile/src/features`). There is no consumer surface, no calendar, no check-in, and the mobile app's sync is PowerSync over ERP document tables (`@avuny/sync`, 4,847 lines).

**8. The operator plane is ERP-shaped.** `apps/platform-web` has 21 features for plans, subscriptions, organizations, payments, roles and jobs. A gym operator needs most of those, but the subscription feature is built around one-off invoices and the organization feature around ERP orgs with modules.

What the second product can genuinely take: the resolver and snapshot model, the RBAC evaluator and `grantsAll` (with 4.2 fixed), the subscription state machine, the provider port and ledger idempotency, the job dispatcher, the platform admin identity model, and the generic packages. What it must build: member identity, booking and capacity, recurring charging, proration, and its own module catalog.
