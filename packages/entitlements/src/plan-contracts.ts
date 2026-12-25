import { z } from "@avuny/zod"

import {
  ADDON_CODE_MAX_LENGTH,
  LIMIT_UNLIMITED,
  OVERRIDE_REASON_MAX_LENGTH,
  PLAN_CODE_MAX_LENGTH,
  PLAN_CODE_PATTERN,
  PLAN_NAME_MAX_LENGTH,
  SUBSCRIPTION_STATUSES,
} from "./constants.js"
import { isFiniteOnlyLimit } from "./finite-limits.js"
import { createEntitlementKeySchema } from "./keys.js"
import type { ModuleRegistry } from "./registry.js"
import { EntitlementValueSchema } from "./snapshot.js"

/**
 * Plan/add-on/override contract vocabulary (plan/SPEC.md, SPEC 5),
 * migrated from books contracts/entitlement/schemas.ts. Named
 * exclusions: plan/add-on price schemas and billing intervals stay
 * with the billing kernel lane (report section 6); module-key and
 * finite-only validation take the injected registry/key set
 * (report section 3 FIX). No schema/table home is decided here.
 */
const id = z.string().uuid()
const timestamp = z.string().datetime()

export const SubscriptionStatusSchema = z.enum(SUBSCRIPTION_STATUSES)

export const PlanSchema = z.object({
  id,
  code: z.string().trim().regex(PLAN_CODE_PATTERN).max(PLAN_CODE_MAX_LENGTH),
  name: z.string().trim().min(1).max(PLAN_NAME_MAX_LENGTH),
  /** Ladder position; higher tier includes more. */
  tier: z.number().int().min(0),
  /** Shown on the public pricing page (Q10 hides `legacy`). */
  isPublic: z.boolean(),
  /** Self-serve checkout allowed; Enterprise is admin-grant only (Q8). */
  isPurchasable: z.boolean(),
  /** Default trial length in days, 0 = no trial (Q4: 14 for Pro). */
  trialDays: z.number().int().min(0),
  sort: z.number().int().min(0),
  metadata: z.record(z.string(), z.unknown()).nullish(),
})
export type Plan = z.infer<typeof PlanSchema>

export const PlanInputSchema = PlanSchema.omit({ id: true })
export type PlanInput = z.infer<typeof PlanInputSchema>

/**
 * One row of what a plan includes (SPEC 5 `plan_entitlements`): the kind is
 * carried by the key prefix, the value shape follows the kind.
 */
export function createPlanEntitlementSchema<K extends string>(
  registry: ModuleRegistry<K>,
  finiteOnlyLimitKeys: ReadonlySet<string>
) {
  return z
    .object({
      id,
      planId: id,
      key: createEntitlementKeySchema(registry),
      value: EntitlementValueSchema,
    })
    .superRefine((row, ctx) => {
      if (row.key.startsWith("module.") && typeof row.value !== "boolean") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Module entitlements are boolean",
        })
      }
      if (
        row.key.startsWith("limit.") &&
        (typeof row.value !== "number" ||
          !Number.isInteger(row.value) ||
          row.value < LIMIT_UNLIMITED)
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Limit entitlements are integers, -1 = unlimited",
        })
      }
      if (
        isFiniteOnlyLimit(row.key, finiteOnlyLimitKeys) &&
        typeof row.value === "number" &&
        row.value < 0
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Storage and document limits can never be unlimited",
        })
      }
    })
}

export function createPlanEntitlementInputSchema<K extends string>(
  registry: ModuleRegistry<K>
) {
  return z.object({
    key: createEntitlementKeySchema(registry),
    value: EntitlementValueSchema,
  })
}

export function createAddonSchema<K extends string>(
  registry: ModuleRegistry<K>
) {
  return z.object({
    id,
    code: z.string().trim().regex(PLAN_CODE_PATTERN).max(ADDON_CODE_MAX_LENGTH),
    name: z.string().trim().min(1).max(PLAN_NAME_MAX_LENGTH),
    /** What the add-on grants (modules, features) or increments (limits). */
    key: createEntitlementKeySchema(registry),
    /** Limit add-ons add this per quantity; module/feature add-ons use 1. */
    increment: z.number().int().min(1),
    isActive: z.boolean(),
  })
}

/**
 * Owner switch row (`organization_modules`). Rows are created lazily; a
 * missing row means the catalog `defaultOn` for that module (SPEC 5).
 */
export function createModuleSwitchSchema<K extends string>(
  registry: ModuleRegistry<K>
) {
  return z.object({
    moduleKey: z.enum(registry.keys as unknown as readonly [K, ...K[]]),
    enabled: z.boolean(),
  })
}

/** Admin grant (`organization_entitlement_overrides`), R1: applied last. */
export function createEntitlementOverrideSchema<K extends string>(
  registry: ModuleRegistry<K>
) {
  return z.object({
    id,
    orgId: id,
    key: createEntitlementKeySchema(registry),
    value: EntitlementValueSchema,
    reason: z.string().trim().min(1).max(OVERRIDE_REASON_MAX_LENGTH),
    grantedBy: id,
    /** Null = no expiry. */
    expiresAt: timestamp.nullish(),
  })
}

/** Catalog definition shapes; the catalog rows themselves are product seed. */
export interface CatalogModuleDefinition {
  /** `module.<key>` */
  key: string
  moduleKey: string
  label: string
  /** Where the module is enforced (route group, middleware), for the admin matrix. */
  enforcedBy: string | null
  defaultOn: boolean
  showLocked: boolean
  sort: number
}

export interface CatalogFeatureDefinition {
  /** `feature.<name>` */
  key: string
  label: string
  valueType: "boolean" | "enum"
  /** Ordered, lowest first. Required for `enum`. */
  enumValues?: readonly string[]
  defaultValue: boolean | string
  enforcedBy: string | null
  sort: number
}

export interface CatalogLimitDefinition {
  /** `limit.<name>` */
  key: string
  label: string
  unit: string
  scope?: string | null
  /** -1 = unlimited, except for finite-only limits, whose default is 0. */
  defaultValue: number
  enforcedBy: string | null
  sort: number
}
