import { isFiniteOnlyLimit } from "./finite-limits.js"
import type { EntitlementValue } from "./snapshot.js"

/**
 * Plan version validation (PLATFORM-ADMIN-SPEC 4.2, Q20, PA-R8 to
 * PA-R10), migrated from books `packages/entitlements/src/plan-version.ts`
 * at `a5915c8f` (prep report section 9, slice 3). Only the pure
 * validation half migrates here: draft/publish/rollback storage is
 * the persistence shell, gated on table homes. Everything is read
 * from the inputs; the host passes the catalog snapshot, the module
 * dependency map and the finite-only limit keys, so no product
 * module or limit is named.
 *
 * Named divergence: books imported `isFiniteOnlyLimit(key)` from
 * contracts with the product key set baked in; here the set is
 * injected (report section 3 FIX, slice-2 pattern). Behaviour is
 * unchanged for the same key set.
 */

export interface DraftEntry {
  key: string
  value: EntitlementValue
}

export interface CatalogSnapshot {
  modules: ReadonlySet<string>
  features: ReadonlyMap<
    string,
    { valueType: string; enumValues: readonly string[] }
  >
  limits: ReadonlySet<string>
}

export type PlanVersionIssueCode =
  "KEY_UNKNOWN" | "VALUE_INVALID" | "DEPENDENCY_MISSING" | "PRICE_REQUIRED"

export interface PlanVersionIssue {
  code: PlanVersionIssueCode
  key?: string
  message: string
}

export interface ValidateInput {
  entries: readonly DraftEntry[]
  catalog: CatalogSnapshot
  /** `module.x` -> the `module.y` keys it needs. `core` and other always-on modules are left out. */
  moduleDependsOn: Readonly<Record<string, readonly string[]>>
  isPurchasable: boolean
  activePriceCount: number
  /** Limit keys that can never be unlimited; injected product seed. */
  finiteOnlyLimitKeys: ReadonlySet<string>
}

/** Pure check of a draft before it is published (PA-R8 to PA-R10). */
export function validatePlanVersion(input: ValidateInput): PlanVersionIssue[] {
  const issues: PlanVersionIssue[] = []
  const on = new Set<string>()

  for (const { key, value } of input.entries) {
    if (key.startsWith("module.")) {
      if (!input.catalog.modules.has(key)) {
        issues.push({
          code: "KEY_UNKNOWN",
          key,
          message: `Unknown or retired module ${key}`,
        })
      } else if (typeof value !== "boolean") {
        issues.push({
          code: "VALUE_INVALID",
          key,
          message: `${key} must be true or false`,
        })
      } else if (value) on.add(key)
    } else if (key.startsWith("feature.")) {
      const f = input.catalog.features.get(key)
      if (!f) {
        issues.push({
          code: "KEY_UNKNOWN",
          key,
          message: `Unknown or retired feature ${key}`,
        })
      } else if (
        f.valueType === "boolean"
          ? typeof value !== "boolean"
          : !f.enumValues.includes(String(value))
      ) {
        issues.push({
          code: "VALUE_INVALID",
          key,
          message: `Invalid value for ${key}`,
        })
      }
    } else if (key.startsWith("limit.")) {
      const finiteOnly = isFiniteOnlyLimit(key, input.finiteOnlyLimitKeys)
      if (!input.catalog.limits.has(key)) {
        issues.push({
          code: "KEY_UNKNOWN",
          key,
          message: `Unknown or retired limit ${key}`,
        })
      } else if (
        typeof value !== "number" ||
        !Number.isInteger(value) ||
        value < (finiteOnly ? 0 : -1)
      ) {
        issues.push({
          code: "VALUE_INVALID",
          key,
          message: `${key} ${finiteOnly ? "must be a whole number, 0 or more. It can never be unlimited" : "must be a whole number, or -1 for unlimited"}`,
        })
      }
    } else {
      issues.push({ code: "KEY_UNKNOWN", key, message: `Unknown key ${key}` })
    }
  }

  for (const key of on) {
    for (const dep of input.moduleDependsOn[key] ?? []) {
      if (!on.has(dep)) {
        issues.push({
          code: "DEPENDENCY_MISSING",
          key,
          message: `${key} needs ${dep}`,
        })
      }
    }
  }

  if (input.isPurchasable && input.activePriceCount === 0) {
    issues.push({
      code: "PRICE_REQUIRED",
      message: "A purchasable plan needs at least one active price",
    })
  }
  return issues
}
