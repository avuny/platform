import { z } from "@avuny/zod"

import {
  ACCESS_STATES,
  FEATURE_STATES,
  LIMIT_UNLIMITED,
  MODULE_STATES,
  type AccessState,
  type FeatureState,
  type ModuleState,
} from "./constants.js"

/**
 * Snapshot vocabulary migrated from books
 * contracts/entitlement/schemas.ts (value + resolved-module +
 * snapshot subset). Divergence, named: `modules` is a generic string
 * record, not z.enum(erp product keys) — the registry is injected,
 * so the kernel cannot name a product's keys (report section 3).
 * Plan/add-on/override schemas stay with later slices.
 */
export const EntitlementValueSchema = z.union([
  z.boolean(),
  z.string(),
  z.number().int(),
])
export type EntitlementValue = z.infer<typeof EntitlementValueSchema>

/** Limit value: integer, `-1` means unlimited (LIMIT_UNLIMITED). */
export const LimitValueSchema = z.number().int().min(LIMIT_UNLIMITED)

export const ModuleStateSchema = z.enum(MODULE_STATES)
export const FeatureStateSchema = z.enum(FEATURE_STATES)
export const AccessStateSchema = z.enum(ACCESS_STATES)

/** Per-module resolution inside the snapshot (SPEC 3.3). */
export const ResolvedModuleSchema = z.object({
  state: ModuleStateSchema,
  /** Plan, add-on or override grants the module (before switch/deps). */
  entitled: z.boolean(),
  /** Owner switch position (catalog defaultOn when never switched). */
  switchedOn: z.boolean(),
})
export type ResolvedModule = z.infer<typeof ResolvedModuleSchema>

/**
 * Stored resolution for one organization, recomputed in the same
 * transaction as any input change; `version` bumps every recompute
 * and readers compare versions, no time-based cache (R5).
 */
export const EntitlementSnapshotSchema = z.object({
  orgId: z.string().uuid(),
  version: z.number().int().min(0),
  accessState: AccessStateSchema,
  /** Every registry module, keyed by its catalog key. */
  modules: z.record(z.string(), ResolvedModuleSchema),
  /** Resolved `feature.*` values (boolean or enum string). */
  features: z.record(z.string(), z.union([z.boolean(), z.string()])),
  /** State of each mentioned `feature.*` key. Absent in older snapshots. */
  featureStates: z.record(z.string(), FeatureStateSchema).optional(),
  /** Resolved `limit.*` values (-1 = unlimited). */
  limits: z.record(z.string(), LimitValueSchema),
  computedAt: z.string().datetime(),
})
export type EntitlementSnapshot = z.infer<typeof EntitlementSnapshotSchema>

export type { AccessState, FeatureState, ModuleState }
