import { describe, expect, it } from "vitest"
import { decideCiTier } from "./ci-tier.js"
import { playwrightDefaults } from "./playwright-defaults.js"

describe("decideCiTier", () => {
  it("ready PR on dev carries the full matrix", () => {
    const decision = decideCiTier({
      event: "pull_request",
      isDraft: false,
      baseRef: "dev",
      files: ["packages/ui/src/button.tsx"],
    })
    expect(decision).toMatchObject({ tier: "full", unit: true, integration: true, e2e: true })
  })

  it("draft PR with only light paths skips expensive tiers but never unit", () => {
    const decision = decideCiTier({
      event: "pull_request",
      isDraft: true,
      baseRef: "dev",
      files: ["products/erp/web/src/app.tsx", "docs/notes.md"],
    })
    expect(decision).toMatchObject({
      tier: "draft-affected",
      unit: true,
      integration: false,
      e2e: false,
    })
  })

  it("draft PR touching api/shared paths fails safe to expensive tiers", () => {
    for (const file of [
      "products/erp/api/src/routes.ts",
      "packages/auth/src/session.ts",
      ".github/workflows/ci.yml",
      "some/unclassified/path.ts",
    ]) {
      const decision = decideCiTier({
        event: "pull_request",
        isDraft: true,
        baseRef: "dev",
        files: [file],
      })
      expect(decision.integration, file).toBe(true)
      expect(decision.e2e, file).toBe(true)
    }
  })

  it("docs-only PR is the docs tier", () => {
    expect(
      decideCiTier({
        event: "pull_request",
        isDraft: false,
        baseRef: "dev",
        files: ["docs/versioning.md", "README.md"],
      }).tier,
    ).toBe("docs")
  })

  it("dev push is affected smoke; empty diff fails safe to full expensive", () => {
    expect(
      decideCiTier({ event: "push", refName: "dev", files: ["packages/i18n/src/en.ts"] }),
    ).toMatchObject({ tier: "dev-smoke", integration: false })
    expect(decideCiTier({ event: "push", refName: "dev", files: [] })).toMatchObject({
      tier: "dev-smoke",
      integration: true,
      e2e: true,
    })
  })

  it("main push, dispatch and schedule run full", () => {
    for (const input of [
      { event: "push" as const, refName: "main", files: ["README.md"] },
      { event: "workflow_dispatch" as const, files: [] },
      { event: "schedule" as const, files: [] },
    ]) {
      expect(decideCiTier(input)).toMatchObject({ tier: "full", integration: true, e2e: true })
    }
  })
})

describe("playwrightDefaults", () => {
  it("carries the books-proven shape, CI-gated where books gates it", () => {
    const ci = playwrightDefaults({ ci: true })
    expect(ci.testMatch).toBe("**/*.e2e.ts")
    expect(ci.fullyParallel).toBe(true)
    expect(ci.forbidOnly).toBe(true)
    expect(ci.retries).toBe(1)
    expect(ci.workers).toBe(2)
    expect(ci.use.actionTimeout).toBe(30_000)
    expect(ci.use.navigationTimeout).toBe(45_000)

    const local = playwrightDefaults({ ci: false })
    expect(local.forbidOnly).toBe(false)
    expect(local.retries).toBe(0)
    expect(local.workers).toBeUndefined()
  })
})
