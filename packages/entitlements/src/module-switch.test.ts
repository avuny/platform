import { describe, expect, it } from "vitest"

import {
  finishModuleSwitchOff,
  listModuleStates,
  planModuleSwitch,
  type ModuleSnapshotEntry,
} from "./module-switch.js"
import type { ModuleRegistry } from "./registry.js"

/**
 * Characterisation tests for the pure half of books
 * `packages/entitlements/src/module-switch.ts` at `a5915c8f`. Books
 * has no unit test for this file (its coverage is the server
 * organization-module integration tests); these cases pin the books
 * decision logic and check ordering branch by branch.
 */
type Key = "core" | "sales" | "inventory" | "reports"
const registry: ModuleRegistry<Key> = {
  keys: ["core", "sales", "inventory", "reports"],
  modules: {
    core: { dependsOn: [], switchable: false, defaultOn: true },
    sales: { dependsOn: ["core"], switchable: true, defaultOn: true },
    inventory: {
      dependsOn: ["core", "sales"],
      switchable: true,
      defaultOn: false,
    },
    reports: { dependsOn: ["sales"], switchable: true, defaultOn: false },
  },
}
const entry = (
  state: ModuleSnapshotEntry["state"],
  entitled = true,
  switchedOn = state === "enabled",
): ModuleSnapshotEntry => ({ state, entitled, switchedOn })

describe("planModuleSwitch", () => {
  it("throws on an unknown module key, with or without the prefix", () => {
    expect(() =>
      planModuleSwitch(registry, {}, { moduleKey: "nope", enabled: true }),
    ).toThrow("Not a module key: nope")
    expect(() =>
      planModuleSwitch(
        registry,
        {},
        { moduleKey: "module.nope", enabled: true },
      ),
    ).toThrow("Not a module key: module.nope")
  })

  it("refuses a non-switchable module before any snapshot check", () => {
    expect(
      planModuleSwitch(registry, undefined, {
        moduleKey: "core",
        enabled: false,
      }),
    ).toEqual({
      action: "refuse",
      result: { ok: false, code: "MODULE_NOT_SWITCHABLE" },
    })
  })

  it("enabling needs entitlement, checked before already-enabled", () => {
    expect(
      planModuleSwitch(
        registry,
        { sales: entry("enabled", false) },
        { moduleKey: "module.sales", enabled: true },
      ),
    ).toEqual({
      action: "refuse",
      result: { ok: false, code: "MODULE_NOT_IN_PLAN" },
    })
    expect(
      planModuleSwitch(registry, {}, { moduleKey: "sales", enabled: true }),
    ).toEqual({
      action: "refuse",
      result: { ok: false, code: "MODULE_NOT_IN_PLAN" },
    })
  })

  it("enabling an enabled module is a no-change", () => {
    expect(
      planModuleSwitch(
        registry,
        { sales: entry("enabled") },
        { moduleKey: "sales", enabled: true },
      ),
    ).toEqual({ action: "none", result: { ok: true, changed: false } })
  })

  it("enabling names the first dependency that is not enabled", () => {
    const modules = {
      core: entry("enabled"),
      sales: entry("off"),
      inventory: entry("off"),
    }
    expect(
      planModuleSwitch(registry, modules, {
        moduleKey: "inventory",
        enabled: true,
      }),
    ).toEqual({
      action: "refuse",
      result: {
        ok: false,
        code: "MODULE_BLOCKED_BY_DEPENDENCY",
        module: "sales",
      },
    })
  })

  it("enabling writes when entitled and every dependency is enabled", () => {
    const modules = {
      core: entry("enabled"),
      sales: entry("enabled"),
      inventory: entry("off"),
    }
    expect(
      planModuleSwitch(registry, modules, {
        moduleKey: "module.inventory",
        enabled: true,
      }),
    ).toEqual({ action: "write", key: "inventory", enabled: true })
  })

  it("disabling an off module is a no-change and never asks for facts", () => {
    expect(
      planModuleSwitch(
        registry,
        { sales: entry("off"), reports: entry("enabled") },
        { moduleKey: "sales", enabled: false },
      ),
    ).toEqual({ action: "none", result: { ok: true, changed: false } })
  })

  it("disabling names the first enabled dependent in registry order, before facts", () => {
    const modules = {
      sales: entry("enabled"),
      inventory: entry("enabled"),
      reports: entry("enabled"),
    }
    expect(
      planModuleSwitch(registry, modules, {
        moduleKey: "sales",
        enabled: false,
      }),
    ).toEqual({
      action: "refuse",
      result: {
        ok: false,
        code: "MODULE_HAS_ENABLED_DEPENDENT",
        module: "inventory",
      },
    })
  })

  it("disabling with no enabled dependent asks for in-use facts", () => {
    const modules = { sales: entry("enabled"), reports: entry("off") }
    expect(
      planModuleSwitch(registry, modules, {
        moduleKey: "sales",
        enabled: false,
      }),
    ).toEqual({ action: "needs-in-use-facts", key: "sales" })
  })

  it("disabling a module absent from the snapshot still asks for facts", () => {
    expect(
      planModuleSwitch(registry, {}, { moduleKey: "reports", enabled: false }),
    ).toEqual({ action: "needs-in-use-facts", key: "reports" })
  })
})

describe("finishModuleSwitchOff", () => {
  it("in-use blockers refuse with the blockers passed through", () => {
    const blockers = [
      { code: "OPEN_PERIOD", message: "Close the period first." },
    ]
    expect(finishModuleSwitchOff("sales", blockers)).toEqual({
      action: "refuse",
      result: { ok: false, code: "MODULE_IN_USE", blockers },
    })
  })

  it("no blockers writes the switch-off", () => {
    expect(finishModuleSwitchOff("sales", [])).toEqual({
      action: "write",
      key: "sales",
      enabled: false,
    })
  })
})

describe("listModuleStates", () => {
  it("maps registry order with locked/false defaults for absent entries", () => {
    expect(
      listModuleStates(registry, { sales: entry("off", true, false) }),
    ).toEqual([
      {
        key: "core",
        state: "locked",
        entitled: false,
        switchedOn: false,
        switchable: false,
        dependsOn: [],
      },
      {
        key: "sales",
        state: "off",
        entitled: true,
        switchedOn: false,
        switchable: true,
        dependsOn: ["core"],
      },
      {
        key: "inventory",
        state: "locked",
        entitled: false,
        switchedOn: false,
        switchable: true,
        dependsOn: ["core", "sales"],
      },
      {
        key: "reports",
        state: "locked",
        entitled: false,
        switchedOn: false,
        switchable: true,
        dependsOn: ["sales"],
      },
    ])
  })
})
