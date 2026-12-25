import type { ModuleState } from "./constants.js"
import type { ModuleRegistry } from "./registry.js"

/**
 * Organization module switch decision (books SPEC 2.1, R2), pure half
 * of books `module-switch.ts` at `a5915c8f`. The plan decides what a
 * module is entitled to; the switch row decides whether it is on.
 * Enabling needs the plan to include the module and every dependency
 * enabled; disabling is refused while another enabled module depends
 * on it, because the resolver would otherwise leave that dependent
 * `blocked_by_dependency`.
 *
 * Divergences, named: the product registry and the snapshot's module
 * entries are injected instead of importing a product catalog and
 * loading the snapshot; the in-use facts provider, the switch write
 * and the recompute stay in the gated persistence shell. The decision
 * is therefore two-step — `planModuleSwitch` returns
 * `needs-in-use-facts` only after every earlier refusal, so the shell
 * consults the provider at exactly the point books does, and
 * `finishModuleSwitchOff` maps its blockers to the books result.
 *
 * There is deliberately no data-loss check here: switching a module
 * off hides screens, it deletes nothing, and a blocker list without a
 * product decision would either block every real switch or none
 * (books issue #958).
 */

/** One reason a module cannot be switched off yet, phrased for the owner who asked. */
export interface ModuleInUseBlocker {
  /** A stable code the client can branch on, e.g. `OPEN_PERIOD` or `DRAFT_DOCUMENTS`. */
  code: string
  /** The sentence the switch-off screen shows beside the module. */
  message: string
}

export type ModuleSwitchResult<K extends string = string> =
  | { ok: true; changed: boolean }
  | { ok: false; code: "MODULE_IN_USE"; blockers: ModuleInUseBlocker[] }
  | { ok: false; code: "MODULE_NOT_SWITCHABLE" }
  | { ok: false; code: "MODULE_NOT_IN_PLAN" }
  | {
      ok: false
      code: "MODULE_BLOCKED_BY_DEPENDENCY" | "MODULE_HAS_ENABLED_DEPENDENT"
      module: K
    }

/** The snapshot facts the decision reads, per module key. */
export interface ModuleSnapshotEntry {
  state: ModuleState
  entitled: boolean
  switchedOn: boolean
}

export type ModuleSwitchPlan<K extends string = string> =
  | { action: "refuse"; result: ModuleSwitchResult<K> }
  | { action: "none"; result: { ok: true; changed: false } }
  | { action: "needs-in-use-facts"; key: K }
  | { action: "write"; key: K; enabled: boolean }

export function planModuleSwitch<K extends string>(
  registry: ModuleRegistry<K>,
  modules: Readonly<Partial<Record<K, ModuleSnapshotEntry>>> | undefined,
  input: {
    /** Either `hr_attendance` or the stored `module.hr_attendance`. */
    moduleKey: string
    enabled: boolean
  },
): ModuleSwitchPlan<K> {
  const key = input.moduleKey.startsWith("module.")
    ? input.moduleKey.slice("module.".length)
    : input.moduleKey
  if (!(registry.keys as readonly string[]).includes(key))
    throw new Error(`Not a module key: ${input.moduleKey}`)
  const moduleKey = key as K

  const spec = registry.modules[moduleKey]
  if (!spec.switchable)
    return {
      action: "refuse",
      result: { ok: false, code: "MODULE_NOT_SWITCHABLE" },
    }

  const current = modules?.[moduleKey]

  if (input.enabled) {
    if (current?.entitled !== true)
      return {
        action: "refuse",
        result: { ok: false, code: "MODULE_NOT_IN_PLAN" },
      }
    if (current.state === "enabled")
      return { action: "none", result: { ok: true, changed: false } }
    for (const dependency of spec.dependsOn) {
      if (modules?.[dependency]?.state !== "enabled")
        return {
          action: "refuse",
          result: {
            ok: false,
            code: "MODULE_BLOCKED_BY_DEPENDENCY",
            module: dependency,
          },
        }
    }
  } else {
    if (current?.state === "off")
      return { action: "none", result: { ok: true, changed: false } }
    for (const other of registry.keys) {
      if (other === moduleKey) continue
      if (!registry.modules[other].dependsOn.includes(moduleKey)) continue
      if (modules?.[other]?.state === "enabled")
        return {
          action: "refuse",
          result: {
            ok: false,
            code: "MODULE_HAS_ENABLED_DEPENDENT",
            module: other,
          },
        }
    }
    // Nothing enabled depends on it, so the only thing left that can
    // refuse is the module itself: the shell loads its in-use facts
    // now, and only now, as books does.
    return { action: "needs-in-use-facts", key: moduleKey }
  }

  return { action: "write", key: moduleKey, enabled: true }
}

/** Second step of a switch-off: in-use blockers refuse, none writes. */
export function finishModuleSwitchOff<K extends string>(
  key: K,
  blockers: ModuleInUseBlocker[],
): ModuleSwitchPlan<K> {
  if (blockers.length > 0)
    return {
      action: "refuse",
      result: { ok: false, code: "MODULE_IN_USE", blockers },
    }
  return { action: "write", key, enabled: false }
}

/** Every module with its resolved state, for the settings screen. */
export function listModuleStates<K extends string>(
  registry: ModuleRegistry<K>,
  modules: Readonly<Partial<Record<K, ModuleSnapshotEntry>>> | undefined,
): {
  key: K
  state: ModuleState
  entitled: boolean
  switchedOn: boolean
  switchable: boolean
  dependsOn: readonly K[]
}[] {
  return registry.keys.map((key) => {
    const spec = registry.modules[key]
    const entry = modules?.[key]
    return {
      key,
      state: entry?.state ?? "locked",
      entitled: entry?.entitled ?? false,
      switchedOn: entry?.switchedOn ?? false,
      switchable: spec.switchable,
      dependsOn: spec.dependsOn,
    }
  })
}
