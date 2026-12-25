import {
  canDisable,
  type CanDisableInput,
  type DisableBlocker,
} from "./can-disable.js"
import type { FeatureState } from "./constants.js"

/**
 * Organization feature switch decision (books FEATURES-SPEC 6 and
 * 8b), pure half of books `feature-switch.ts` at `a5915c8f`.
 * Enabling needs the plan to include the feature. Disabling runs
 * `canDisable` on facts the owning module supplies (drafts, usage,
 * dependents, one-way locks), so this package names no feature.
 *
 * Divergences, named: the snapshot's feature states are injected
 * instead of loading the snapshot; the facts/setup providers, the
 * switch write and the recompute stay in the gated persistence
 * shell. The decision is therefore two-step — `planFeatureSwitch`
 * returns `needs-setup` / `needs-disable-facts` only after every
 * earlier refusal, so the shell consults a provider at exactly the
 * point books does, and the finish steps map its answer to the books
 * result.
 */

export type FeatureSwitchFacts = Omit<CanDisableInput, "key">

export type FeatureSwitchResult =
  | { ok: true; changed: boolean }
  | { ok: false; code: "FEATURE_NOT_IN_PLAN" | "FEATURE_FROZEN" }
  | { ok: false; code: "FEATURE_NEEDS_SETUP"; missing: string[] }
  | { ok: false; code: "FEATURE_CANNOT_DISABLE"; blockers: DisableBlocker[] }

export type FeatureSwitchPlan =
  | { action: "refuse"; result: FeatureSwitchResult }
  | { action: "none"; result: { ok: true; changed: false } }
  | { action: "needs-setup"; key: string }
  | { action: "needs-disable-facts"; key: string }
  | { action: "write"; key: string; enabled: boolean }

export function planFeatureSwitch(
  featureStates: Readonly<Record<string, FeatureState>> | undefined,
  input: { key: string; enabled: boolean },
): FeatureSwitchPlan {
  const { key, enabled } = input
  if (!key.startsWith("feature.")) throw new Error(`Not a feature key: ${key}`)

  const state = featureStates?.[key]

  if (enabled) {
    if (state === "frozen")
      return {
        action: "refuse",
        result: { ok: false, code: "FEATURE_FROZEN" },
      }
    if (state === undefined || state === "locked")
      return {
        action: "refuse",
        result: { ok: false, code: "FEATURE_NOT_IN_PLAN" },
      }
    if (state === "enabled")
      return { action: "none", result: { ok: true, changed: false } }
    return { action: "needs-setup", key }
  }

  if (state === "off")
    return { action: "none", result: { ok: true, changed: false } }
  return { action: "needs-disable-facts", key }
}

/** Second step of a switch-on: missing setup refuses, ready writes. */
export function finishFeatureSwitchOn(
  key: string,
  setupMissing: string[],
): FeatureSwitchPlan {
  if (setupMissing.length > 0)
    return {
      action: "refuse",
      result: { ok: false, code: "FEATURE_NEEDS_SETUP", missing: setupMissing },
    }
  return { action: "write", key, enabled: true }
}

/** Second step of a switch-off: `canDisable` blockers refuse, none writes. */
export function finishFeatureSwitchOff(
  key: string,
  facts: FeatureSwitchFacts,
): FeatureSwitchPlan {
  const check = canDisable({ key, ...facts })
  if (!check.ok)
    return {
      action: "refuse",
      result: {
        ok: false,
        code: "FEATURE_CANNOT_DISABLE",
        blockers: check.blockers,
      },
    }
  return { action: "write", key, enabled: false }
}
