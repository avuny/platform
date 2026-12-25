import {
  createEntitlementKeySchema,
  createPlanEntitlementSchema,
  isFiniteOnlyLimit,
} from "@avuny/entitlements"
import { describe, expect, it } from "vitest"

import {
  DOCUMENT_QUOTA_TYPES,
  ENTITLEMENT_FEATURE_CATALOG,
  ENTITLEMENT_LIMIT_CATALOG,
  ERP_FINITE_ONLY_LIMIT_KEYS,
  ERP_KNOWN_ENTITLEMENT_KEYS,
  ERP_MODULE_KEYS,
  OPT_IN_FEATURES,
  STARTER_LIMITS,
  erpModuleRegistry,
} from "./entitlements-register.js"

/**
 * Characterisation of the erp register seed against books
 * contracts/entitlement/{catalog,document-quotas,finite-limits}
 * behaviour at a5915c8f, now consumed through the kernel
 * vocabulary with this register injected.
 */
describe("erp module registry", () => {
  it("covers every module key with in-registry dependencies", () => {
    expect(Object.keys(erpModuleRegistry.modules).sort()).toEqual(
      [...ERP_MODULE_KEYS].sort()
    )
    for (const key of ERP_MODULE_KEYS)
      for (const dep of erpModuleRegistry.modules[key].dependsOn)
        expect(ERP_MODULE_KEYS).toContain(dep)
  })

  it("keeps core non-switchable and default-on", () => {
    expect(erpModuleRegistry.modules.core.switchable).toBe(false)
    expect(erpModuleRegistry.modules.core.defaultOn).toBe(true)
  })
})

describe("erp finite-only limits", () => {
  it("covers storage, file size and every document quota", () => {
    expect(
      isFiniteOnlyLimit("limit.storage_bytes", ERP_FINITE_ONLY_LIMIT_KEYS)
    ).toBe(true)
    expect(
      isFiniteOnlyLimit(
        "limit.attachment_max_bytes",
        ERP_FINITE_ONLY_LIMIT_KEYS
      )
    ).toBe(true)
    for (const t of DOCUMENT_QUOTA_TYPES)
      expect(isFiniteOnlyLimit(t.key, ERP_FINITE_ONLY_LIMIT_KEYS)).toBe(true)
    expect(isFiniteOnlyLimit("limit.users", ERP_FINITE_ONLY_LIMIT_KEYS)).toBe(
      false
    )
  })

  it("never defaults a finite-only catalog limit to unlimited", () => {
    for (const l of ENTITLEMENT_LIMIT_CATALOG)
      if (isFiniteOnlyLimit(l.key, ERP_FINITE_ONLY_LIMIT_KEYS))
        expect(l.defaultValue).toBeGreaterThanOrEqual(0)
  })

  it("refuses -1 for a finite-only limit through the kernel schema", () => {
    const schema = createPlanEntitlementSchema(
      erpModuleRegistry,
      ERP_FINITE_ONLY_LIMIT_KEYS
    )
    const row = (key: string, value: number) =>
      schema.safeParse({
        id: crypto.randomUUID(),
        planId: crypto.randomUUID(),
        key,
        value,
      }).success
    expect(row("limit.storage_bytes", -1)).toBe(false)
    expect(row("limit.storage_bytes", 5)).toBe(true)
    expect(row("limit.users", -1)).toBe(true)
  })
})

describe("erp catalog seed", () => {
  it("opt-in features are catalog features", () => {
    const featureKeys = ENTITLEMENT_FEATURE_CATALOG.map((f) => f.key)
    for (const key of OPT_IN_FEATURES) expect(featureKeys).toContain(key)
  })

  it("known keys are exactly the feature and limit catalog keys", () => {
    expect(ERP_KNOWN_ENTITLEMENT_KEYS.size).toBe(
      ENTITLEMENT_FEATURE_CATALOG.length + ENTITLEMENT_LIMIT_CATALOG.length
    )
  })

  it("document quota keys are unique and starter limits finite", () => {
    const keys = DOCUMENT_QUOTA_TYPES.map((t) => t.key)
    expect(new Set(keys).size).toBe(keys.length)
    for (const row of STARTER_LIMITS) expect(row.value).toBeGreaterThanOrEqual(0)
  })

  it("kernel key schema accepts erp modules and rejects unknown ones", () => {
    const schema = createEntitlementKeySchema(erpModuleRegistry)
    expect(schema.safeParse("module.purchasing").success).toBe(true)
    expect(schema.safeParse("module.not_a_module").success).toBe(false)
  })
})
