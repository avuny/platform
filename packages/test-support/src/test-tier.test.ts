import { describe, expect, it } from "vitest"
import {
  checkTestTierPaths,
  classifyTestFile,
  TEST_TIER_ALLOWLIST,
} from "./test-tier.js"

describe("classifyTestFile", () => {
  it("unit suffixes classify as unit", () => {
    for (const path of [
      "packages/auth/src/session.test.ts",
      "packages/ui/src/button.test.tsx",
      "tests/postgres/db.test.mjs",
      "packages/lint-config/boundaries.test.mjs",
    ]) {
      expect(classifyTestFile(path), path).toMatchObject({
        tier: "unit",
        status: "ok",
      })
    }
  })

  it("*.int.test.ts classifies as integration", () => {
    expect(
      classifyTestFile("products/erp/api/src/auth/sign-in.int.test.ts"),
    ).toMatchObject({ tier: "integration", status: "ok" })
  })

  it("*.e2e.ts under e2e/ classifies as e2e", () => {
    expect(
      classifyTestFile("products/erp/web/e2e/sign-up-persisted.e2e.ts"),
    ).toMatchObject({ tier: "e2e", status: "ok" })
  })

  it("*.e2e.ts outside e2e/ is drift", () => {
    expect(classifyTestFile("products/erp/web/src/sign-up.e2e.ts")).toMatchObject(
      { tier: "e2e", status: "drift" },
    )
  })

  it("*.spec.* is drift, never a tier", () => {
    for (const path of [
      "packages/hono/src/handle-result.spec.ts",
      "products/erp/web/e2e/sign-up.spec.ts",
    ]) {
      expect(classifyTestFile(path), path).toMatchObject({
        tier: null,
        status: "drift",
      })
    }
  })

  it("*.integration.test.* outside the allowlist is drift", () => {
    expect(
      classifyTestFile("packages/auth/src/session.integration.test.ts"),
    ).toMatchObject({ tier: "integration", status: "drift" })
  })

  it("hybrid suffixes are drift", () => {
    for (const path of [
      "products/erp/web/e2e/sign-up.e2e.test.ts",
      "products/erp/api/src/auth/sign-in.int.ts",
      "products/erp/api/src/auth/sign-in.int.spec.ts",
    ]) {
      expect(classifyTestFile(path), path).toMatchObject({ status: "drift" })
    }
  })

  it("test-shaped names with no tier suffix are drift", () => {
    for (const path of [
      "packages/auth/src/session.test.js",
      "packages/auth/src/session.int.test.tsx",
      "products/erp/web/e2e/sign-up.e2e.tsx",
      "packages/auth/src/session.test.helpers.ts",
    ]) {
      expect(classifyTestFile(path), path).toMatchObject({ status: "drift" })
    }
  })

  it("non-test paths are not-a-test, including test-support itself", () => {
    for (const path of [
      "packages/auth/src/session.ts",
      "packages/test-support/src/test-tier.ts",
      "docs/decisions/D-0008-test-support-home.md",
      "products/erp/web/e2e/fixtures.ts",
      // Gate P3 (PR #303): non-code fixtures and directory segments
      // are not test-shaped code files.
      "packages/auth/fixtures/session.test.data.json",
      "packages/auth/src/session.test/helpers.ts",
      "packages/auth/src/test.helpers.ts",
    ]) {
      expect(classifyTestFile(path), path).toMatchObject({
        tier: null,
        status: "not-a-test",
      })
    }
  })

  it("jobs integration files are allowlisted debt, never clean", () => {
    expect(TEST_TIER_ALLOWLIST).toHaveLength(3)
    for (const entry of TEST_TIER_ALLOWLIST) {
      expect(entry.owner).toBe("avuny-agent-015")
      expect(entry.issue).toBe(140)
      const classification = classifyTestFile(entry.path)
      expect(classification, entry.path).toMatchObject({
        tier: "integration",
        status: "allowlisted-debt",
      })
      expect(classification.reason).toContain("avuny-agent-015")
    }
  })
})

describe("checkTestTierPaths", () => {
  it("clean tree with allowlisted debt passes and names the debt", () => {
    const check = checkTestTierPaths(
      [
        "packages/auth/src/session.test.ts",
        "products/erp/web/e2e/smoke.e2e.ts",
        ...TEST_TIER_ALLOWLIST.map((entry) => entry.path),
      ],
      { fullTree: true },
    )
    expect(check.ok).toBe(true)
    expect(check.drift).toEqual([])
    expect(check.allowlistedDebt).toHaveLength(3)
    expect(check.staleAllowlist).toEqual([])
  })

  it("any drift fails the check", () => {
    const check = checkTestTierPaths([
      "packages/auth/src/session.test.ts",
      "packages/hono/src/handle-result.spec.ts",
    ])
    expect(check.ok).toBe(false)
    expect(check.drift.map((c) => c.path)).toEqual([
      "packages/hono/src/handle-result.spec.ts",
    ])
  })

  it("stale allowlist entry fails only on a full tree", () => {
    const partial = checkTestTierPaths(["packages/auth/src/session.test.ts"])
    expect(partial.ok).toBe(true)
    expect(partial.staleAllowlist).toEqual([])

    const full = checkTestTierPaths(["packages/auth/src/session.test.ts"], {
      fullTree: true,
    })
    expect(full.ok).toBe(false)
    expect(full.staleAllowlist).toEqual([...TEST_TIER_ALLOWLIST])
  })
})
