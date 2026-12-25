import { z } from "@avuny/zod"

import { ENTITLEMENT_KINDS, type EntitlementKind } from "./constants.js"
import type { ModuleRegistry } from "./registry.js"

/**
 * Entitlement key vocabulary (SPEC 2.1), migrated from books
 * contracts/entitlement/schemas.ts. Divergence, named: module keys
 * are validated against the injected registry instead of importing
 * erp PRODUCT_MODULE_KEYS (report section 3 FIX), so the module and
 * union schemas are factories; feature/limit key shapes are
 * registry-free and stay plain schemas.
 */
export const EntitlementKindSchema = z.enum(ENTITLEMENT_KINDS)

/** Feature/limit names: snake_case, dotted segments allowed (`inventory.batch_tracking`). */
const keyName = z
  .string()
  .trim()
  .regex(
    /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*$/,
    "Invalid entitlement key name"
  )

export function createModuleEntitlementKeySchema<K extends string>(
  registry: ModuleRegistry<K>
) {
  return z
    .string()
    .startsWith("module.")
    .refine(
      (key) => (registry.keys as readonly string[]).includes(key.slice(7)),
      "Unknown product module"
    )
}

export const FeatureEntitlementKeySchema = z
  .string()
  .startsWith("feature.")
  .refine(
    (key) => keyName.safeParse(key.slice(8)).success,
    "Invalid feature key"
  )

export const LimitEntitlementKeySchema = z
  .string()
  .startsWith("limit.")
  .refine((key) => keyName.safeParse(key.slice(6)).success, "Invalid limit key")

/** `module.<key>`, `feature.<name>` or `limit.<name>` (SPEC 2.1). */
export function createEntitlementKeySchema<K extends string>(
  registry: ModuleRegistry<K>
) {
  return z.union([
    createModuleEntitlementKeySchema(registry),
    FeatureEntitlementKeySchema,
    LimitEntitlementKeySchema,
  ])
}

/** A validated entitlement key; the kind is the prefix. */
export type EntitlementKey = string

export const moduleEntitlementKey = (productModule: string) =>
  `module.${productModule}` as const
export const featureEntitlementKey = (name: string) =>
  `feature.${name}` as const
export const limitEntitlementKey = (name: string) => `limit.${name}` as const

/** The kind is the key prefix; they can never disagree. */
export const entitlementKindOf = (key: EntitlementKey): EntitlementKind =>
  key.startsWith("module.")
    ? "module"
    : key.startsWith("feature.")
      ? "feature"
      : "limit"
