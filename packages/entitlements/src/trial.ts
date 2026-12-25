import type { ModuleRegistry } from "./registry.js"
import type { EntitlementValue } from "./snapshot.js"
import type { KeyInfoMap } from "./plan-diff.js"

/**
 * Owner rule (2026-12-03): the free trial enables every module and every feature, whatever the
 * target plan. Applied when the entitlements are resolved, so no plan data is rewritten: when the
 * trial ends the organization drops back to what its plan includes.
 *
 * Every switchable module is turned on, and every boolean `feature.*` key of the catalog. Enum
 * features and `limit.*` keys keep the plan's value: a limit is a size, not a switch.
 */
export function withTrialEntitlements<K extends string>(
  rows: readonly { key: string; value: EntitlementValue }[],
  keyInfo: KeyInfoMap,
  registry: ModuleRegistry<K>
): { key: string; value: EntitlementValue }[] {
  const out = new Map(rows.map((r) => [r.key, r.value]))
  for (const m of registry.keys) {
    if (registry.modules[m].switchable) out.set(`module.${m}`, true)
  }
  for (const [key, info] of keyInfo) {
    if (key.startsWith("feature.") && info.kind === "bool") out.set(key, true)
  }
  return [...out].map(([key, value]) => ({ key, value }))
}
