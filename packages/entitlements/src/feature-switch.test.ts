import { describe, expect, it } from "vitest"

import {
  finishFeatureSwitchOff,
  finishFeatureSwitchOn,
  planFeatureSwitch,
} from "./feature-switch.js"

/**
 * Characterisation tests for the pure half of books
 * `packages/entitlements/src/feature-switch.ts` at `a5915c8f`. Books
 * has no unit test for this file (its coverage is the server
 * feature-switch integration tests); these cases pin the books
 * decision logic and check ordering branch by branch.
 */
const key = "feature.multi_warehouse"

describe("planFeatureSwitch", () => {
  it("throws on a non-feature key", () => {
    expect(() =>
      planFeatureSwitch({}, { key: "module.sales", enabled: true }),
    ).toThrow("Not a feature key: module.sales")
  })

  it("enabling a frozen feature refuses frozen, before not-in-plan", () => {
    expect(
      planFeatureSwitch({ [key]: "frozen" }, { key, enabled: true }),
    ).toEqual({
      action: "refuse",
      result: { ok: false, code: "FEATURE_FROZEN" },
    })
  })

  it("enabling a locked or absent feature refuses not-in-plan", () => {
    expect(
      planFeatureSwitch({ [key]: "locked" }, { key, enabled: true }),
    ).toEqual({
      action: "refuse",
      result: { ok: false, code: "FEATURE_NOT_IN_PLAN" },
    })
    expect(planFeatureSwitch(undefined, { key, enabled: true })).toEqual({
      action: "refuse",
      result: { ok: false, code: "FEATURE_NOT_IN_PLAN" },
    })
  })

  it("enabling an enabled feature is a no-change and never asks for setup", () => {
    expect(
      planFeatureSwitch({ [key]: "enabled" }, { key, enabled: true }),
    ).toEqual({
      action: "none",
      result: { ok: true, changed: false },
    })
  })

  it("enabling an off feature asks for setup facts", () => {
    expect(planFeatureSwitch({ [key]: "off" }, { key, enabled: true })).toEqual(
      {
        action: "needs-setup",
        key,
      },
    )
  })

  it("disabling an off feature is a no-change and never asks for facts", () => {
    expect(
      planFeatureSwitch({ [key]: "off" }, { key, enabled: false }),
    ).toEqual({
      action: "none",
      result: { ok: true, changed: false },
    })
  })

  it("disabling any other state asks for disable facts", () => {
    for (const state of ["enabled", "locked", "frozen"] as const) {
      expect(
        planFeatureSwitch({ [key]: state }, { key, enabled: false }),
      ).toEqual({
        action: "needs-disable-facts",
        key,
      })
    }
    expect(planFeatureSwitch(undefined, { key, enabled: false })).toEqual({
      action: "needs-disable-facts",
      key,
    })
  })
})

describe("finishFeatureSwitchOn", () => {
  it("missing setup refuses with the steps passed through", () => {
    expect(finishFeatureSwitchOn(key, ["warehouse"])).toEqual({
      action: "refuse",
      result: {
        ok: false,
        code: "FEATURE_NEEDS_SETUP",
        missing: ["warehouse"],
      },
    })
  })

  it("ready setup writes the switch-on", () => {
    expect(finishFeatureSwitchOn(key, [])).toEqual({
      action: "write",
      key,
      enabled: true,
    })
  })
})

describe("finishFeatureSwitchOff", () => {
  it("canDisable blockers refuse with the blockers passed through", () => {
    expect(
      finishFeatureSwitchOff(key, {
        touches: "structural",
        enabledDependents: [],
        draftCount: 2,
        usedCount: 3,
      }),
    ).toEqual({
      action: "refuse",
      result: {
        ok: false,
        code: "FEATURE_CANNOT_DISABLE",
        blockers: [
          { code: "FEATURE_IN_USE", key, count: 3 },
          { code: "FEATURE_HAS_DRAFTS", key, count: 2 },
        ],
      },
    })
  })

  it("clean facts write the switch-off", () => {
    expect(
      finishFeatureSwitchOff(key, {
        touches: "none",
        enabledDependents: [],
        draftCount: 0,
      }),
    ).toEqual({ action: "write", key, enabled: false })
  })
})
