# @avuny/entitlements

Universal entitlements kernel — pure core + contracts vocabulary + pure validation/switch-decision slices (#125, #149, #155, #158), migrated
books-first from `avuny/books` `packages/entitlements` at `a5915c8f`
per `docs/plans/entitlements-kernel-prep.md` (#51) and D-0007.
Books keeps running on its own copy untouched.

## API

- `createEntitlementResolver(registry)` — pure resolver
  (`resolveEntitlements`, `resolveValues`); caller loads inputs,
  passes `now`, stores the snapshot. Same inputs, same snapshot.
- `applySubscriptionEvent` / subscription machine — pure state
  machine, lifecycle policy injected.
- `diffVersions`, `mergeGenerous` — plan-version diff/merge.
- `canDisable` — feature-disable blockers as data.
- `withTrialEntitlements(rows, keyInfo, registry)` — trial overlay.
- `isModuleEffective`, `isFeatureEffective`, `limitFromSnapshot`,
  `checkLimit` — pure snapshot readers; finite-only limit keys are
  injected so storage/document quotas never read as unlimited.
- Vocabulary: entitlement kinds, module/feature/access states,
  subscription statuses, `LIMIT_UNLIMITED`, refusal error codes,
  snapshot/value schemas and types.
- Contracts vocabulary (#149): entitlement key schemas generic over
  the injected registry (`createEntitlementKeySchema`), finite-only
  limit vocabulary over injected keys, plan/add-on/override/switch
  schemas and catalog definition shapes. Billing price schemas stay
  with the billing lane. The erp register seed (module registry,
  feature/limit catalog, document quotas, finite-only keys) lives in
  `products/erp/packages/contracts`.
- Pure validation (#155): `validatePlanVersion` — draft check before
  publish (unknown keys, bad values, dependency closure, purchasable
  active-price count; finite-only limit keys injected, never
  unlimited) — and `monthPeriod`, the `YYYY-MM` usage-counter period
  key in the organization's timezone. Draft/publish storage and the
  usage counters themselves are persistence, later gated slices.
- Switch decisions (#158): `planModuleSwitch` / `finishModuleSwitchOff`
  / `listModuleStates` and `planFeatureSwitch` /
  `finishFeatureSwitchOn` / `finishFeatureSwitchOff` — the pure
  decision halves of the books module/feature switches (registry and
  snapshot injected, check ordering unchanged; facts providers are
  consulted only at the point books consults them). The switch
  writes, snapshot loading and recompute are persistence, later gated
  slices.

The product module registry (`keys` + `dependsOn`/`switchable`/
`defaultOn`) is injected — the kernel imports no product catalog.
Catalog, system plans, prices and trial/grace policy values are
product seed (D-0007). Persistence (recompute, switch writes, usage,
plan-version storage, lifecycle application, catalog sync), table
definitions and billing are later slices; no schema here.

## Who may import

Any product surface or universal package. This package imports
only `@avuny/zod`; never a product, `@avuny/db`, or drizzle.
