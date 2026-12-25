import { describe, expect, it } from "vitest"

import { createFiniteOnlyLimitKeys } from "./finite-limits.js"
import { validatePlanVersion, type CatalogSnapshot } from "./plan-version.js"

/**
 * Characterisation tests ported from books
 * `packages/entitlements/src/plan-version.test.ts` at `a5915c8f`:
 * same accept/reject behaviour, finite-only limit keys injected
 * (report section 3 FIX). The finite-only cases are added here:
 * books covered that branch through its baked-in contracts key set.
 */
const catalog: CatalogSnapshot = {
  modules: new Set(["module.inventory", "module.purchasing", "module.sales"]),
  features: new Map([
    ["feature.level", { valueType: "enum", enumValues: ["basic", "full"] }],
  ]),
  limits: new Set(["limit.warehouses", "limit.storage_bytes"]),
}
const deps = {
  "module.purchasing": ["module.inventory"],
  "module.sales": ["module.inventory"],
}
const base = {
  catalog,
  moduleDependsOn: deps,
  isPurchasable: false,
  activePriceCount: 0,
  finiteOnlyLimitKeys: createFiniteOnlyLimitKeys(["limit.storage_bytes"]),
}

describe("validatePlanVersion", () => {
  it("accepts a valid draft", () => {
    expect(
      validatePlanVersion({
        ...base,
        entries: [
          { key: "module.inventory", value: true },
          { key: "module.purchasing", value: true },
          { key: "feature.level", value: "full" },
          { key: "limit.warehouses", value: -1 },
        ],
      })
    ).toEqual([])
  })

  it("rejects unknown keys (R6)", () => {
    const issues = validatePlanVersion({
      ...base,
      entries: [
        { key: "module.nope", value: true },
        { key: "limit.x", value: 1 },
        { key: "other", value: 1 },
      ],
    })
    expect(issues.map((i) => i.code)).toEqual([
      "KEY_UNKNOWN",
      "KEY_UNKNOWN",
      "KEY_UNKNOWN",
    ])
  })

  it("rejects bad values", () => {
    const issues = validatePlanVersion({
      ...base,
      entries: [
        { key: "module.inventory", value: "yes" },
        { key: "feature.level", value: "huge" },
        { key: "limit.warehouses", value: -2 },
      ],
    })
    expect(issues.map((i) => i.code)).toEqual([
      "VALUE_INVALID",
      "VALUE_INVALID",
      "VALUE_INVALID",
    ])
  })

  it("requires dependency closure (PA-R9)", () => {
    const issues = validatePlanVersion({
      ...base,
      entries: [{ key: "module.purchasing", value: true }],
    })
    expect(issues).toEqual([
      {
        code: "DEPENDENCY_MISSING",
        key: "module.purchasing",
        message: "module.purchasing needs module.inventory",
      },
    ])
  })

  it("ignores a disabled module's dependencies", () => {
    expect(
      validatePlanVersion({
        ...base,
        entries: [{ key: "module.purchasing", value: false }],
      })
    ).toEqual([])
  })

  it("requires an active price for a purchasable plan (PA-R10)", () => {
    expect(
      validatePlanVersion({ ...base, isPurchasable: true, entries: [] }).map(
        (i) => i.code
      )
    ).toEqual(["PRICE_REQUIRED"])
    expect(
      validatePlanVersion({
        ...base,
        isPurchasable: true,
        activePriceCount: 1,
        entries: [],
      })
    ).toEqual([])
  })

  it("never lets a finite-only limit be unlimited", () => {
    const issues = validatePlanVersion({
      ...base,
      entries: [{ key: "limit.storage_bytes", value: -1 }],
    })
    expect(issues).toEqual([
      {
        code: "VALUE_INVALID",
        key: "limit.storage_bytes",
        message:
          "limit.storage_bytes must be a whole number, 0 or more. It can never be unlimited",
      },
    ])
    expect(
      validatePlanVersion({
        ...base,
        entries: [{ key: "limit.storage_bytes", value: 0 }],
      })
    ).toEqual([])
  })
})
