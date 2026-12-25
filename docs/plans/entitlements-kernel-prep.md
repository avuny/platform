# @avuny/entitlements kernel prep — books TAKE/FIX/ABANDON/NEW (#51)

Status: prep report only (delta 119 train, 2026-12-25). No schema,
no migration, no code migration in this PR. Catalog stays product
data. Kernel split itself is already decided: D-0007 (Khaled
approved 2026-12-22 23:17 EET) — `@avuny/entitlements` owns
subscription state machine, resolver, snapshot recompute,
module/feature switches, quotas, plan versioning; product seed is
module/feature/limit catalog, plan definitions/prices, trial/grace
policy values. This report is the file-by-file evidence for that
split, not a re-decision.

Sources, all read at exact refs:

- books `main` `a5915c8fb0df00975483138aba51c1e7e4ea9025`
  (fetched fresh, read-only): `packages/entitlements` (48 files,
  6,625 LOC incl. tests), `packages/contracts/src/entitlement/`,
  `packages/contracts/src/modules/`,
  `apps/server/src/api/entitlement-refusal.ts` + intl bundle.
- platform `dev` `61eadd810884d3b0665beaac1a367f60716e3c17`:
  `docs/decisions/D-0007-saas-kernels-seeds.md`,
  `docs/books-migration-map.md` (SaaS kernels section),
  `.agents/rules/30-boundaries.md` (used-only, kebab-case).

## 1. What books actually has

Single `.` export; `src/index.ts` re-exports 33 modules plus
`ENTITLEMENT_KINDS`/`EntitlementKind` from
`@avuny/contracts/entitlement`. Dependencies in `package.json`:
`@avuny/contracts`, `@avuny/zod`, `@avuny/db` (all `workspace:*`),
`drizzle-orm ^0.38.0`. Import counts inside the package
(non-test + test): `@avuny/db` x22, `@avuny/contracts/entitlement`
x20, `drizzle-orm` x19, `@avuny/contracts/modules` x6. So unlike
i18n/hono this is not dependency-free: the pure core is small and
the persistence shell is most of the package. Filenames are
already kebab-case; no renames needed.

External consumers (usage evidence, section 5): import sites of
`@avuny/entitlements` outside the package, by area and symbol.

## 2. TAKE — universal kernel, as-is logic

Pure, no `@avuny/db`/`drizzle-orm` import. Characterisation tests
exist and port first (refusal behaviour before cleanup):

| File | LOC | Tests | Why kernel |
| --- | ---: | ---: | --- |
| `resolver.ts` | 271 | 35 | Pure function, no DB/clock/randomness; caller loads inputs, passes `now`, stores result. Imports only contracts vocabulary + product module keys (see FIX). |
| `subscription-machine.ts` | 279 | 13 | Pure state machine, policy injected (`LifecyclePolicy`). |
| `plan-diff.ts` | 93 | 4 | Pure version diff/merge (`diffVersions`, `mergeGenerous`). |
| `can-disable.ts` | 65 | 5 | Pure blocker computation; refusal codes in section 4. |
| `trial.ts` | 25 | 2 | Pure trial entitlement overlay. |

TAKE with persistence seam (logic kernel, storage behind the
D-0006/D-0007 table-definition home — not decided in this prep,
no schema here):

| File | LOC | Coupling today |
| --- | ---: | --- |
| `recompute.ts` | 413 | `@avuny/db` tables (plans, subscriptions, addons, overrides, switches, audit) + drizzle. Snapshot versioning/no-op-write/audit semantics are kernel; table homes are the build slice. |
| `port.ts` | 114 | Pure snapshot readers (`isModuleEffective`, `isFeatureEffective`, `limitFromSnapshot`, `checkLimit`, 4 tests) + `createEntitlementPort(db)` shell. Split pure/shell at migration. |
| `feature-switch.ts` | 85 | `@avuny/db` only (no drizzle). Refusal codes section 4. |
| `module-switch.ts` | 156 | contracts + `@avuny/db`. Refusal codes section 4. |
| `usage.ts` | 109 | db + drizzle; 1 test — characterise counters before porting. |
| `document-quota.ts` | 154 | db + drizzle. Finite-only limit semantics live in contracts (`finite-limits.ts`). |
| `catalog-sync.ts` | 171 | db + drizzle. Structural-only sync per D-0007 (admin display data never overwritten, removed keys deactivated). |
| `plan-version.ts` | 440 | db + drizzle; 6 tests. Validation half (`validatePlanVersion`) is pure; draft/publish/rollback half is persistence. |
| `plan-propagation.ts` | 164 | db + drizzle. |
| `plan-keys.ts` | 49 | db + drizzle. |
| `subscription-lifecycle.ts` | 165 | db + drizzle; policy values are seed (D-0007), transition application is kernel. |
| `subscription-start.ts` | 250 | db + drizzle. |
| `subscription-admin.ts` | 231 | db + drizzle. |
| `subscription-sweep.ts` | 118 | db + drizzle. |
| `new-org-defaults.ts` | 79 | db + drizzle; default values are product seed, load/write shape is kernel. |

## 3. FIX — take only with a named change

- **Product module registry coupling.** `resolver.ts`, `port.ts`,
  `recompute.ts`, `module-switch.ts`, `trial.ts` import
  `PRODUCT_MODULES`/`PRODUCT_MODULE_KEYS`/`ProductModuleKey` from
  `@avuny/contracts/modules` — that is erp product data inside the
  kernel. D-0007 centre: kernels are generic over the product
  register module. Migration must inject the module registry
  (keys + dependency/switchable facts) instead of importing it.
  This is the one structural change; behaviour unchanged,
  characterisation tests ported first.
- **Contracts vocabulary home.** Books keeps entitlement
  vocabulary in `@avuny/contracts/entitlement` (schemas, catalog,
  system-plans, errors, constants, finite-limits,
  document-quotas, new-org-defaults, billing). In platform the
  kernel owns logic + its contract (30-boundaries); catalog and
  system-plans are product seed and stay in the product contracts
  register. Errors/constants/snapshot types move with the kernel.
- **Barrel.** Books re-exports everything from `.`, including
  billing. Platform exports follow D-0003 (subpaths); exact
  subpath list is a build-slice decision, proposed default:
  `.` pure core, `./drizzle` table definitions (D-0006 pattern),
  persistence shell behind the same package. Not decided here.
- **Message keys.** See section 4: only 4 of the refusal codes
  have locale keys in books; the rest fall back to English prose
  at the gate. Kernel prep names the full key set; adding keys
  is build-slice work, not invented here.

## 4. Refusal codes + message keys (contract prep)

Stable UPPER_SNAKE codes, clients/tests match on the strings
(books `packages/contracts/src/entitlement/errors.ts`, SPEC 6.2):

| Code | Meaning (books) | Locale key in books |
| --- | --- | --- |
| `MODULE_NOT_ENABLED` | module switched off/locked for org | yes |
| `MODULE_DEPENDENCY_LOCKED` | enabling blocked, dependency locked | no |
| `MODULE_REQUIRED_BY` | disabling blocked, dependents listed | no |
| `FEATURE_NOT_IN_PLAN` | feature not granted by plan/add-on/override | yes |
| `LIMIT_REACHED` | numeric quota reached; creation blocked, reads open | no |
| `ENTITLEMENT_KEY_UNKNOWN` | unknown catalog key (R6) | no |
| `PLAN_NOT_PURCHASABLE` | hidden/legacy/admin-grant plan | no |
| `SUBSCRIPTION_ACCESS_RESTRICTED` | write blocked by access state | yes |

Message-key pattern (books `entitlement-refusal.ts`): gates
resolve `entitlement:errors.<CODE>` themselves because they return
`c.json` directly, bypassing `handleResult` error translation;
English sentence is the fallback when locale/key is missing.
Bundle today (`apps/server/src/api/intl/locales/entitlement/
{en,ar}.json`): `SUBSCRIPTION_ACCESS_RESTRICTED`,
`MODULE_NOT_ENABLED`, `FEATURE_NOT_IN_PLAN`, plus `FEATURE_OFF`
which is not in the code table above — a books inconsistency to
resolve at migration (either add the code or drop the key),
named here, not silently carried.

Internal result codes (not gate refusals; keep as typed unions):
feature-switch `FEATURE_FROZEN`, `FEATURE_NEEDS_SETUP`,
`FEATURE_CANNOT_DISABLE`; can-disable blockers
`FEATURE_IRREVERSIBLE`, `FEATURE_LOCKED_IN_USE`,
`FEATURE_IN_USE`, `FEATURE_HAS_DRAFTS`, `FEATURE_HAS_DEPENDENTS`;
module-switch `MODULE_IN_USE`, `MODULE_NOT_SWITCHABLE`,
`MODULE_NOT_IN_PLAN`, `MODULE_BLOCKED_BY_DEPENDENCY`,
`MODULE_HAS_ENABLED_DEPENDENT`; plan-version issues
`KEY_UNKNOWN`, `VALUE_INVALID`, `DEPENDENCY_MISSING`,
`PRICE_REQUIRED`; recompute `ENTITLEMENT_ORGANIZATION_NOT_FOUND`;
port reasons `locked | off | frozen | unknown_key |
access_restricted`.

## 5. Resolver contract (inputs/outputs, as books proves)

`resolveEntitlements(input: ResolveInput): EntitlementSnapshot`
(pure; `resolveValues` is the lower-level half).

Inputs: `orgId`, `version` (caller owns, previous + 1), `now`,
`planEntitlements: readonly {key, value}[] | null` (null still
resolves, core stays on), optional `addons` (`{key, increment,
quantity}`; quantity only for `limit.*`), `overrides`
(`{key, value, expiresAt?}`; expired ignored), module `switches`,
`featureSwitches` (missing row = on when entitled),
`optInFeatures`, `knownKeys` (feature/limit keys rejected when
unknown, R6; module keys always registry-checked), `accessState`
(default `full`), `previousStates`/`previousFeatureStates`
(wind-down/frozen detection), `windDownDone`.

Output: `EntitlementSnapshot` (contracts type): module states,
feature values + feature states, limit values, version, access
state. Throws `EntitlementKeyUnknownError`
(`code = ENTITLEMENT_KEY_UNKNOWN`, carries `key` + `source`) and
`EntitlementValueInvalidError` (`key` + `source`). Same inputs,
same snapshot — that determinism is the characterisation target.

## 6. ABANDON / not this kernel

- **`billing/*` (13 files, ~1,566 LOC)** — provider port,
  Paymob/Stripe/fake gateways, invoices, checkout, bank transfer,
  legal details, provider events/failure. D-0007 makes this the
  separate `@avuny/billing` kernel (map order: billing after
  entitlements). It rides in the books entitlements barrel today;
  it does not migrate with #51. Named, not dropped: billing lane
  takes it with its own TAKE/FIX/ABANDON/NEW.
- **Catalog + system plans as kernel data** — books
  `contracts/entitlement/catalog.ts` + `system-plans.ts`
  (free/pro/max/legacy) and `contracts/modules/*` are erp seed.
  Kernel ships derivation + sync machinery generic over the
  registry (D-0007); workout seeds its own.
- **Unused exports** — per 30-boundaries, any exported symbol
  with zero external consumers in books is abandoned at
  migration, listed with usage evidence (section 7). No symbol
  is pre-judged here beyond that evidence.

## 7. Usage evidence

Method: `git grep` for `from "@avuny/entitlements"` and dynamic
`import("@avuny/entitlements")` over tracked files outside the
package, then parse named imports (incl. dynamic destructuring)
per site. At books `a5915c8f`:

- **130 import sites in 129 files**: `apps/server` 111
  (104 static + 7 dynamic, all dynamic in
  `apps/server/src/api/test-support/`), `apps/platform-server`
  19, nowhere else. Split 65 test / 65 non-test sites. No
  subpath, default, namespace, side-effect or re-export imports.
  This confirms the prior prep audit's 130-site figure
  (2026-12-22, #51 comment 7958571114); a static-only recount
  gives 123 and misses the 7 dynamic test-support imports.
- **67 distinct symbols** imported externally of **185 exported**
  (incl. the 2 contracts re-exports), 252 symbol occurrences.
  Heaviest: `getEntitlementSnapshot` x39,
  `recomputeEntitlements` x37, `consumeDocumentQuota` x10,
  `EntitlementPort` x8 (type-only), `createDraft` x7,
  `ModuleInUseBlocker` x6 (type-only), then x5:
  `createEntitlementPort`, `isFeatureEffective`,
  `loadNewOrgDefaults`, `publishDraft`, `setDraftEntries`,
  `syncCatalog`, `transitionSubscription`. The shape matters:
  consumers use the persistence shell and port, almost never
  the pure core directly.
- **118 exported symbols have zero external consumers.** Most are
  internal-only and stay as package-internal code, losing only
  the export: e.g. `resolveEntitlements`/`resolveValues`
  (used by `recompute.ts`), `canDisable` (`feature-switch.ts`),
  `diffVersions`/`mergeGenerous` (propagation/start/recompute),
  `applySubscriptionEvent` (`subscription-lifecycle.ts`),
  `withTrialEntitlements` (`recompute.ts`), `loadKeyInfo`
  (4 internal callers), `checkLimit`/`isModuleEffective`
  (port methods), plus their input/result types. The rest are
  billing-internal types/helpers for the billing lane to judge
  the same way. Per 30-boundaries none of the 118 migrates as a
  public export without a named consumer; internal use is the
  evidence for keeping the code, not the export. Files whose
  every export has an external consumer: `module-switch.ts`,
  `billing/bank-transfer.ts`, `billing/gateway-registry.ts`,
  `billing/legal-details.ts`.

## 8. NEW — what platform needs that books does not have

- Registry injection seam (FIX above): kernel generic over the
  product register type; books hard-imports erp modules.
- `./drizzle` table-definition home + per-product migrations
  (D-0006 cost named per PR) — build slice, owner-gated schema.
- Full `entitlement:errors.<CODE>` locale key set en/ar.
- Workout seed + adoption proof (D-0007 reuse proof at auth S6);
  a needed kernel change there is a named divergence, not a fork.

## 9. Proposed build order (for coordinator, not started)

1. Pure core + characterisation tests (resolver, machine,
   plan-diff, can-disable, trial, port readers).
2. Contracts vocabulary (errors, snapshot, constants) with
   registry injection; erp register seed.
3. Persistence shell (recompute, switches, usage/quota,
   plan-version/propagation, lifecycle/start/admin/sweep,
   catalog-sync) once table homes are ruled.
4. Billing stays out; separate kernel lane.

Owner-reserved, unchanged by this prep: schema/table homes,
trial/grace policy values, plan prices, provider choice/secrets,
dev-to-main. Proposed default: approve order above; silence is
not approval.
