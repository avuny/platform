import { LIMIT_UNLIMITED } from "./constants.js"
import type { EntitlementSnapshot } from "./snapshot.js"

/**
 * Pure snapshot readers: the pure half of books port.ts, split from
 * the DB-backed createEntitlementPort shell (report section 2).
 * Divergence, named: finite-only limit keys are injected by the
 * caller instead of importing document-quota product keys
 * (books finite-limits.ts); a product passes its storage/document
 * quota keys so they never read as unlimited.
 */
const EMPTY_FINITE_ONLY: ReadonlySet<string> = new Set()

export type EffectiveReason =
  "locked" | "off" | "frozen" | "unknown_key" | "access_restricted"

export type EffectiveResult =
  { effective: true } | { effective: false; reason: EffectiveReason }

/** Module state in a snapshot. Unknown keys are not effective. */
export function isModuleEffective(
  snapshot: EntitlementSnapshot,
  key: string
): EffectiveResult {
  const mod = snapshot.modules[key]
  if (!mod) return { effective: false, reason: "unknown_key" }
  if (mod.state === "enabled") return { effective: true }
  if (mod.state === "locked") return { effective: false, reason: "locked" }
  if (mod.state === "off") return { effective: false, reason: "off" }
  return { effective: false, reason: "frozen" }
}

/**
 * A `feature.*` key in a snapshot. A feature is effective when its resolved value is `true` or a
 * non-empty enum string. A missing key is `locked`: the plan does not include it.
 */
export function isFeatureEffective(
  snapshot: EntitlementSnapshot,
  key: string
): EffectiveResult {
  const state = snapshot.featureStates?.[key]
  if (state === "frozen") return { effective: false, reason: "frozen" }
  if (state === "off") return { effective: false, reason: "off" }
  const value = snapshot.features[key]
  if (value === undefined) return { effective: false, reason: "locked" }
  if (value === false || value === "")
    return { effective: false, reason: "off" }
  return { effective: true }
}

/** A `limit.*` value: `null` means unlimited, a number is the cap, `undefined` key means no cap set. */
export function limitFromSnapshot(
  snapshot: EntitlementSnapshot,
  key: string,
  finiteOnlyLimitKeys: ReadonlySet<string> = EMPTY_FINITE_ONLY
): number | null {
  const value = snapshot.limits[key]
  // Storage and document quotas are never unlimited: a missing or -1 value allows nothing.
  if (finiteOnlyLimitKeys.has(key)) {
    return typeof value === "number" && value >= 0 ? value : 0
  }
  if (value === undefined || value === LIMIT_UNLIMITED) return null
  return value
}

export type LimitCheck =
  | { allowed: true; limit: number | null }
  | { allowed: false; limit: number; current: number }

/** Creation is allowed while `current` is below the cap. Reads and edits are never limited (R12). */
export function checkLimit(
  snapshot: EntitlementSnapshot,
  key: string,
  current: number,
  finiteOnlyLimitKeys: ReadonlySet<string> = EMPTY_FINITE_ONLY
): LimitCheck {
  const limit = limitFromSnapshot(snapshot, key, finiteOnlyLimitKeys)
  if (limit === null || current < limit) return { allowed: true, limit }
  return { allowed: false, limit, current }
}

