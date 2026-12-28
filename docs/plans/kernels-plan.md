# Kernels: shape, sequencing, and the four open decisions

Status: proposed 2026-12-24. Owner decisions open (§6). Supersedes nothing:
D-0007 stands, and this turns it into something an agent can pick up.
Read at books `main` `a5915c8f` (2026-12-20) and platform `dev` `61eadd81`.
Rules: `.agents/rules/30-boundaries.md`, `docs/decisions/D-0006`, `D-0007`.
Map and analysis: [`platform-map.md`](../platform-map.md),
[`platform-analysis.md`](../platform-analysis.md).

> **Shipped-state check, 2026-12-28** (added by agent-009 on delivery; the text
> below is as written on 24 Dec). Books `main` has not moved — `a5915c8f` is
> still the tip, so §1 and §8's books evidence stands. On platform `dev`
> `4c6597a8`:
>
> - **§4's prerequisite has partly landed.** The drizzle store and the first
>   migrations exist (`packages/auth/src/drizzle/store.ts`,
>   `products/erp/packages/db/drizzle/0000_black_micromax.sql` and
>   `0001_audit_append_only.sql`) with a real-Postgres race suite, and the
>   deployable Worker entry closed (#162). #10 stays open, so the prerequisite is
>   narrower than "no store": it is now the criteria #10 still names.
> - **The issue numbers in §4 have moved.** #51 (entitlements) is closed; #56,
>   #57 and #58 are open. #83's bump gate still names erp web and erp mobile.
> - **The migration count is reconciled rather than left open.** Books at
>   `a5915c8f` has 131 journaled migrations (`packages/db/drizzle/meta/_journal.json`,
>   idx 0-130) and 132 `.sql` files; the extra file is `rls/sync_rls.sql`, whose own
>   header says it is not applied by any migration and not in the journal. The body
>   now says 131 journaled migrations, and the four `CREATE TRIGGER` statements are
>   counted over that set.
> - **Everything else in §8 checked and still exists** at this head:
>   `docs/books-migration-map.md` §SaaS kernels, `docs/plans/auth-build-plan.md`
>   §5.4, `docs/frontend-standards.md` §7, `docs/versioning.md` §2 and
>   `packages/auth/src/ports.ts`.


## 1. What books actually has (measured, not assumed)

| Question | Answer | Evidence (books `main`) |
| --- | --- | --- |
| Does the resolver carry a precedence ladder and a breakdown trace? | Three layers, in code order: plan values, then add-ons (additive for `limit.*`, a grant for module/feature), then unexpired overrides (last wins). Plus module and feature switches, a module dependency graph, `winding_down`/`frozen` states, an `accessState`, and a versioned snapshot. No `admin_deny`/`promo_grant` distinction, no per-key provenance trace. | `packages/entitlements/src/resolver.ts:156-271` |
| Is there RLS? | No. No migration creates a policy. `sync_rls.sql` is opt-in, unapplied and out of the journal, and its header says why: policies gate on `current_setting('app.org_id')`, production runs `drizzle-orm/neon-http` which is stateless per query, so a `SET` cannot carry. Isolation is service-level `org_id` scoping plus composite foreign keys. | `packages/db/drizzle/sync_rls.sql:1-32`; `0015:76` disables RLS on a table; `0007:109-116` shows `(org_id, parent_id) REFERENCES parent(org_id, id)` |
| Does the Paymob path do app-managed renewal? | No, and nothing else auto-charges. Paymob is one-off Intention plus Unified Checkout: `cancel()` is a no-op, `refund()` throws `PAYMOB_REFUND_NOT_SUPPORTED`, the webhook takes only `TRANSACTION` events. Stripe is `checkout/sessions` only. The lifecycle sweep moves time-based state only and never charges. | `paymob-gateway.ts:105-197`, `stripe-gateway.ts:49-92`, `subscription-sweep.ts:18-25` |
| What is in the packages? | `@avuny/entitlements` is 58 files covering everything in §3 plus `billing/` (port, registry, factory, four adapters, invoices, provider events). RBAC is a pure evaluator in contracts plus a catalog and a DB seed. Usage is one atomic conditional upsert per `(org, key, YYYY-MM)`. | `packages/entitlements/src/`, `packages/contracts/src/role/rbac.ts:1-58`, `usage.ts:36-84` |

### Three books defects the migration must not inherit

Verified at the same commit: each is a place where books does less than its own
rule, comment or test says, so reusing it as-is would port the gap.

- **A signed underpayment settles the invoice in full.** The gateway callback
  (`apps/platform-server/src/api/modules/payment-webhook/webhook.routes.ts:27-55`)
  verifies the signature and hands each event to `apply()`, which receives the
  event's `amountMinor` and `currency` and reads neither; it finds the pending
  payment by provider reference and calls `confirmPayment` with only a clock
  (`provider-events.ts:86-120`). The payment row's amount and currency were
  copied from the invoice when the row was created (`invoices.ts:200-201`), and
  `confirmPayment`'s currency check compares that copy with its source
  (`invoices.ts:256`). The gateway's amount never reaches the ledger. Platform
  must store the provider's amount and currency on the payment row and refuse to
  settle on a mismatch or an amount below the outstanding balance.
- **A non-owner can escalate their own role, by three routes.** The rule says
  anyone who creates or edits a role must satisfy `grantsAll`
  (`.agents/rules/60-rbac.md:5`). Only `setMemberRoles` implements it
  (`role.service.ts:469`). `create()` and `update()` check the catalog and never
  call it (`role.service.ts:269-386`), the routes gate on `create:role` and
  `update:role` alone (`create-role.route.ts:33`, `update-role.route.ts:35`), and
  the catalog check explicitly permits `*` (`permission-catalog.ts:132-137`).
  `assignRole` checks nothing at all (`role.service.ts:522-535`), and its only
  caller is invitation acceptance (`organization-invitation.service.ts:268`),
  where creation checked only that the role exists (`:325-336`). So anyone who can
  invite can hand out a role they do not hold, and a member holding `update:role`
  can rewrite their own custom role to `*:*`. `@avuny/rbac` must carry the guard
  on create, update, assign and invite, with a test for each.
- **A second, weaker operator path sits inside the tenant api.** `/admin`
  authorises on a column on `users` (`platformRole`, `users.ts:29`) rather than on
  `platform_admins`, through `require-role.middleware.ts:11-14`, with no TOTP and
  no separate session, and its routes act on any user in any tenant
  (`user-actions.route.ts:37`, `/users/{id}/suspend`). That is a security finding,
  not a migration detail: the tenancy and rbac slices must replace it with the
  real operator plane and delete the column-based check.
- **Three schema comments promise triggers no migration creates.** Org code
  immutable (`organizations.ts:79`), member type immutable
  (`organizations.ts:164`), managed-only role assignment (`role.ts:127`). Across
  the 131 journaled migrations (the tree holds 132 `.sql` files; the extra one is
  the standalone, unjournaled `rls/sync_rls.sql`, which no migration applies)
  there are exactly four `CREATE TRIGGER` statements, all
  on `platform_audit_events` (`0035:119-123`, `0036:3`, `0084:9`). All three
  invariants are application-enforced only. Port the tables and write the
  triggers, or delete the comments; a comment that claims a constraint is worse
  than none.
- **A state with a writer and no reader.** `organizations.status = 'suspended'`
  exists, and the operator plane can set it
  (`platform-organization.service.ts:613`, writing at `:587-588`; the tenant
  `/admin` module only suspends users, `admin.repo.ts:290`). Nothing reads it: the
  snapshot's `accessState` is what the caller passed or the previous snapshot,
  defaulting to `"full"` (`recompute.ts:301`), and the only derivation is
  `deriveAccessState` inside the subscription lifecycle
  (`subscription-lifecycle.ts:109-126`), which runs on a lifecycle event. A
  suspended org with an active subscription produces no such event, so it stays
  `"full"` and the access gate cannot refuse its writes (`access-gate.ts:96-98`
  refuses only `"restricted"`). Migration must build the connection and prove it
  with a test that fails without it. The class is any state with a schema, a
  resolver branch and no writer or no reader; the review names a second instance,
  `past_due`, which I did not verify.

## 2. What we keep, and what we drop

- **Drop RLS as the isolation mechanism.** Keep composite foreign keys and
  `org_id` scoping; RLS only later, with a driver that carries request-scoped
  settings and a live test that sets org B and proves org A's rows invisible.
- **Drop automatic renewal from v1.** Billing v1 is checkout, webhook, invoice
  ledger and time-based lifecycle. Card-on-file auto-charge is a separate
  decision, and books deliberately does not do it.
- **Keep the resolver's shape** and, if a denial source or a trace is ever
  needed, add fields to the snapshot rather than a second resolver. **Keep usage
  counters** (one atomic conditional upsert) as the first metering mechanism; an
  event ledger starts only when a product needs per-event audit or overage.
  **Keep the code registry plus seed** (D-0007), which gives typed keys.

## 3. Shape

Four universal kernels, each owning logic and its own table definitions
(`/drizzle`, D-0006), each product supplying seeds through one register module in
its contracts package.

| Kernel | Owns | Books source |
| --- | --- | --- |
| `@avuny/tenancy` | organizations, memberships, invitations, tenant-context resolution, org status gates | `packages/db/src/schema/organization/`, server tenancy services |
| `@avuny/rbac` | statement evaluator (deny wins, wildcards, resource-id scoping), resolver and cache, role and assignment tables, system-role seed sync | `packages/contracts/src/role/`, `packages/db/seed/permissions.seed.ts` |
| `@avuny/entitlements` | subscription machine, lifecycle and sweep, resolver, snapshot and recompute, module and feature switches, usage counters, plan version/diff/propagation, catalog sync | `packages/entitlements/src/` |
| `@avuny/billing` | invoices, payments, provider events, checkout/refund/webhook application, provider port and adapters, legal details, invoice numbering | `packages/entitlements/src/billing/` |

Composition and runtime rules are already decided and are not reopened: the
product api wires kernel stores on the product's own connection and transaction
(D-0006); a kernel never imports a product; interactive transactions need the
Neon WebSocket pool or Hyperdrive with caching off
(`docs/plans/auth-build-plan.md` §5.4); no Redis and no long-lived process on
Workers. Request order is authenticate, then resolve the tenant, then gate:
books mounts its access gate above authentication (`routes.ts:181`), so an
anonymous POST already costs a snapshot read there, and it closed that hole on
the module gate only, with `hasVerifiableAccessToken` (#2004, books `dev`).

### The operator plane

Books already runs a second surface for its own staff, not for customers:
`apps/platform-server` (223 TypeScript files, 1.2 MB, 41 integration tests, its
own job dispatcher, deployed behind `PLATFORM_DEPLOY_ENABLED` at
`deploy.yml:140,279`) and `apps/platform-web`, with its own identity
(`platform_admins`: invite-only, TOTP required before `active`, `locked_until`),
its own sessions, its own RBAC tables, its own append-only audit
(`platform_audit_events`, the only tables with triggers), and `platform_*`
modules for organizations, subscriptions, payments and roles
(`0035_platform_identity.sql`). The gateway callback lives there too
(`payment-webhook/webhook.routes.ts`).

So this is a migration, not a build: port the operator plane cleaned, with the
fixes §1 already names, plus PBKDF2 in place of bcryptjs and a scoped database
role. Placement, not design: it stays a separate surface with a separate
identity, never `/ops` inside a tenant api, and the `/admin` path from §1 is
deleted rather than ported. Its migration carries the organization suspend and
unsuspend actions it already has (`platform-organization.service.ts:613,623`) and
wires them to the resolver, which is the missing half in §1. It is gated on
tenancy and rbac landing (its roles are its own, the engine is the same) and on
the owner's answer to the separate-app question that
`docs/frontend-standards.md` §7 still leaves open.

## 4. Sequencing

**Prerequisite, not a kernel:** a real store and the first migration for auth
(#10). Every kernel store needs the same connection, transaction and race
discipline, and there is none today (`platform-analysis.md` §1.1).

1. **tenancy (#56)** first: membership is the tenant context every later kernel
   resolves against. Consumed by auth S7 (#16). It owes the seat-cap fix: books
   reads the limit, counts, then writes with no lock
   (`organization-user.service.ts:238-252`), so two invites race past the cap.
2. **rbac (#57)** second: pure code plus two tables plus a seed, and it unblocks
   permission-gated routes for every later slice. Its definition of done carries
   all three escalation routes from §1 and the deletion of the `/admin` check.
3. **entitlements (#51)** third. Its pure half (machine, resolver, plan
   version/diff, snapshot) needs no database and runs in parallel with tenancy,
   exactly as books builds it. Its stores need tenancy. It owes three fail-open
   gates, not one: `access-gate.ts:93-95` (a failed snapshot read lets the write
   through), `module-gate.ts:135-140` (`isModuleEnabled` returns `true` on a
   failed read, and its comment argues for that), and `feature-gates.ts:65-68`
   (a failed read calls `next()`). What each should do instead is D6, and each
   needs a test that proves whichever way it goes. Condition of done: authenticate,
   resolve, then gate, with no entitlement read on unauthenticated traffic, and
   org suspension reachable in the snapshot by a test that fails without the
   connection (§1).
4. **billing (#58)** last: it needs the entitlements state machine and the
   messaging ports, and it is the only kernel gated on owner-only provider
   accounts and secrets.

The operator plane is not a fifth step in this chain; it starts once tenancy and
rbac exist, as its own surface.

## 5. What each kernel owes before it counts as done

A store proven against real Postgres with a race test where the claim is
concurrency; a seed command that is idempotent and reports a summary; contracts
carrying codes and stable message keys only (D-0004); a named divergence list
against the books files it was ported from, with none unnamed; and a
`docs/plans/<kernel>.md` of its own written when its turn comes.

The first version bump is #83's gate, which names erp web **and** erp mobile, so
`mobile-ui` and the erp mobile host move with it; a web-only bump is the owner's
call, not a default (`docs/versioning.md` §2).

## 6. The open decisions (owner)

| # | Decision | Recommendation | What the alternative costs |
| --- | --- | --- | --- |
| D1 | Catalog source of truth: code registry plus seed, or database with admin APIs | Registry plus seed (D-0007) | No typed keys, catalog edits become migrations, and the seed-versus-admin conflict books already solved comes back |
| D2 | Tenant integrity: composite foreign keys, RLS, or both | Composite FKs and `org_id` scoping; RLS later only with a carrying driver and a live isolation test | RLS cannot be carried on the current driver, and it guards reads, not writes |
| D3 | Runtime for locks and background work | No design that needs advisory locks; Workers cron for sweeps; `FOR UPDATE` inside one transaction when a lock is genuinely needed | Long-lived workers and Redis are not available on Workers; a design that assumes them needs a different runtime first |
| D4 | Is "tenant" the right noun | Decide per product: erp = organization (books' word), workout = user or space, kernel table named `organizations` with the product owning the display term | Baking `tenant` into table names makes a later product decision a migration |
| D5 | Where the operator plane lives | A separate surface and a separate identity, decided before its first slice | `/ops` inside the tenant api shares tenant auth and RBAC with staff access, which is worse than books |
| D6 | What a failed entitlement read does, separately for reads and for writes | Fail closed on writes; let reads degrade to what they can still serve; never let a failed read surface as a denial, because "you may not" and "we could not tell" are different answers and the second must not look like the first | Gate open on error is what books does, and it is test-asserted rather than forgotten: `access-gate.test.ts:96-104` builds a port whose snapshot throws and asserts a POST gets 200, so reversing it means changing a test that encodes a decision and arguing why the old reasoning was wrong, not flipping an assertion. The recommended shape costs two paths per gate and a could-not-determine error every caller must handle |
| D7 | What a suspended organization can still do | Reads, export and billing recovery stay open, writes close. Suspension is an abuse response, and cutting a tenant off from its own data turns a fraud action into a hostage situation; books already reads lapsed organizations as read-only (`routes.ts:177-179`) | The alternative needs a support path for every suspension and a legal argument for withholding a customer's data, and it makes the abuse response the more expensive one to run |

## 7. What this plan leaves out

- Per-kernel plans, one each, written when the kernel's turn comes.
- Auto-charge renewal, overage billing, reconciliation and a provider contract
  test suite: none is proven in books, and each needs a decision record first.
- The monetization documents as structure: input for §6, not a module map.

## 8. Evidence

Books `main` `a5915c8f`: `packages/entitlements/src/` (resolver, usage, recompute, subscription-lifecycle,
subscription-sweep, provider-events, `billing/*`), `packages/contracts/src/role/{rbac,permission-catalog}.ts`,
`.agents/rules/60-rbac.md`, `apps/server/src/api/{access-gate,module-gate,feature-gates,routes}.ts` with their tests,
`apps/server/src/api/modules/{role,admin,organization-user,organization-invitation,billing}`,
`apps/platform-server/` (`platform-organization.service.ts`, `payment-webhook/webhook.routes.ts`),
`packages/db/src/schema/{organization/organizations,access-control/role,user/users}.ts`, `packages/db/drizzle/` (131 journaled migrations, 132 SQL files),
`.github/workflows/deploy.yml`. Books `dev`: `module-gate.ts` (#2004).
Platform `dev` `61eadd81`: `docs/books-migration-map.md` §SaaS kernels, `D-0006`, `D-0007`,
`docs/plans/auth-build-plan.md` §5.4, `docs/frontend-standards.md` §7, `packages/auth/src/ports.ts`.
