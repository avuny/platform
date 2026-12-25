import { describe, expect, it } from "vitest"

import { booksRegistry } from "./books-registry.fixture.js"
import { createFiniteOnlyLimitKeys, isFiniteOnlyLimit } from "./finite-limits.js"
import {
  createEntitlementKeySchema,
  entitlementKindOf,
  featureEntitlementKey,
  limitEntitlementKey,
  moduleEntitlementKey,
} from "./keys.js"
import {
  PlanSchema,
  createModuleSwitchSchema,
  createPlanEntitlementSchema,
} from "./plan-contracts.js"

/**
 * Characterisation tests ported from books
 * contracts/entitlement/{schemas,finite-limits}.test.ts at a5915c8f:
 * same accept/reject behaviour, registry and finite-only keys
 * injected (report section 3 FIX).
 */
const EntitlementKeySchema = createEntitlementKeySchema(booksRegistry)
const finiteOnly = createFiniteOnlyLimitKeys([
  "limit.storage_bytes",
  "limit.attachment_max_bytes",
  "limit.sales_invoices_per_month",
])
const PlanEntitlementSchema = createPlanEntitlementSchema(
  booksRegistry,
  finiteOnly
)
const ModuleSwitchSchema = createModuleSwitchSchema(booksRegistry)

describe("entitlement keys (SPEC 2.1)", () => {
  it("accepts module keys for real product modules only", () => {
    expect(EntitlementKeySchema.safeParse("module.purchasing").success).toBe(
      true
    )
    expect(EntitlementKeySchema.safeParse("module.not_a_module").success).toBe(
      false
    )
  })

  it("accepts feature and limit keys with dotted snake_case names", () => {
    expect(
      EntitlementKeySchema.safeParse("feature.inventory.batch_tracking").success
    ).toBe(true)
    expect(EntitlementKeySchema.safeParse("limit.items").success).toBe(true)
    expect(EntitlementKeySchema.safeParse("limit.Bad-Name").success).toBe(false)
    expect(EntitlementKeySchema.safeParse("other.items").success).toBe(false)
  })

  it("derives the kind from the key prefix", () => {
    expect(entitlementKindOf(moduleEntitlementKey("inventory"))).toBe("module")
    expect(entitlementKindOf(featureEntitlementKey("custom_roles"))).toBe(
      "feature"
    )
    expect(entitlementKindOf(limitEntitlementKey("items"))).toBe("limit")
  })
})

describe("plan entitlements", () => {
  const base = {
    id: "3b6c6f8e-9c36-4f62-9b0a-9c5d2d2f0a11",
    planId: "7a1e2d3c-4b5a-4c6d-8e7f-9a0b1c2d3e4f",
  }

  it("requires boolean values for module rows", () => {
    expect(
      PlanEntitlementSchema.safeParse({
        ...base,
        key: "module.purchasing",
        value: true,
      }).success
    ).toBe(true)
    expect(
      PlanEntitlementSchema.safeParse({
        ...base,
        key: "module.purchasing",
        value: 1,
      }).success
    ).toBe(false)
  })

  it("requires integer values with -1 floor for limit rows", () => {
    expect(
      PlanEntitlementSchema.safeParse({
        ...base,
        key: "limit.items",
        value: -1,
      }).success
    ).toBe(true)
    expect(
      PlanEntitlementSchema.safeParse({
        ...base,
        key: "limit.items",
        value: -2,
      }).success
    ).toBe(false)
    expect(
      PlanEntitlementSchema.safeParse({
        ...base,
        key: "limit.items",
        value: 1.5,
      }).success
    ).toBe(false)
  })

  it("allows boolean and enum-string feature rows", () => {
    expect(
      PlanEntitlementSchema.safeParse({
        ...base,
        key: "feature.custom_roles",
        value: true,
      }).success
    ).toBe(true)
    expect(
      PlanEntitlementSchema.safeParse({
        ...base,
        key: "feature.accounting_level",
        value: "basic",
      }).success
    ).toBe(true)
  })

  it("refuses -1 for a finite-only limit but not for others", () => {
    const row = (key: string, value: number) =>
      PlanEntitlementSchema.safeParse({ ...base, key, value }).success
    expect(row("limit.storage_bytes", -1)).toBe(false)
    expect(row("limit.storage_bytes", 5)).toBe(true)
    expect(row("limit.users", -1)).toBe(true)
  })
})

describe("finite-only limits", () => {
  it("covers exactly the injected keys", () => {
    expect(isFiniteOnlyLimit("limit.storage_bytes", finiteOnly)).toBe(true)
    expect(isFiniteOnlyLimit("limit.sales_invoices_per_month", finiteOnly)).toBe(
      true
    )
    expect(isFiniteOnlyLimit("limit.users", finiteOnly)).toBe(false)
  })
})

describe("plans and switches", () => {
  it("accepts a plan row (SPEC 5)", () => {
    const plan = {
      id: "3b6c6f8e-9c36-4f62-9b0a-9c5d2d2f0a11",
      code: "pro",
      name: "Pro",
      tier: 1,
      isPublic: true,
      isPurchasable: true,
      trialDays: 14,
      sort: 1,
    }
    expect(PlanSchema.safeParse(plan).success).toBe(true)
    expect(PlanSchema.safeParse({ ...plan, code: "Pro Plan!" }).success).toBe(
      false
    )
  })

  it("switches reference product module keys only", () => {
    expect(
      ModuleSwitchSchema.safeParse({ moduleKey: "inventory", enabled: false })
        .success
    ).toBe(true)
    expect(
      ModuleSwitchSchema.safeParse({
        moduleKey: "purchase_order",
        enabled: false,
      }).success
    ).toBe(false)
  })
})
