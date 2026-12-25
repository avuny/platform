import { describe, expect, it } from "vitest"
import { decideCiTier } from "./ci-tier.js"
import { formatCiTierSummary, parseCiTierEnv } from "./ci-tier-cli.js"

describe("parseCiTierEnv", () => {
  it("maps workflow env + file list to a CiTierInput", () => {
    const input = parseCiTierEnv(
      {
        CI_TIER_EVENT: "pull_request",
        CI_TIER_IS_DRAFT: "true",
        CI_TIER_BASE_REF: "dev",
        CI_TIER_REF_NAME: "bot-037/testing-s2a",
      },
      "packages/i18n/src/locales.ts\n\ndocs/notes.md\n",
    )
    expect(input).toEqual({
      event: "pull_request",
      isDraft: true,
      baseRef: "dev",
      refName: "bot-037/testing-s2a",
      files: ["packages/i18n/src/locales.ts", "docs/notes.md"],
    })
    // End to end through the rule: draft + light paths only.
    expect(decideCiTier(input)).toMatchObject({
      tier: "draft-affected",
      unit: true,
      integration: false,
      e2e: false,
    })
  })

  it("defaults draft/base/ref when the event does not carry them", () => {
    const input = parseCiTierEnv(
      { CI_TIER_EVENT: "push", CI_TIER_REF_NAME: "dev" },
      "",
    )
    expect(input).toMatchObject({ isDraft: false, files: [] })
    expect(input.baseRef).toBeUndefined()
    // Empty diff fails safe to the expensive tiers (advisory only).
    expect(decideCiTier(input)).toMatchObject({
      tier: "dev-smoke",
      integration: true,
      e2e: true,
    })
  })

  it("refuses an unknown event instead of guessing a tier", () => {
    expect(() => parseCiTierEnv({ CI_TIER_EVENT: "release" }, "")).toThrow(
      /CI_TIER_EVENT/,
    )
    expect(() => parseCiTierEnv({}, "")).toThrow(/CI_TIER_EVENT/)
  })
})

describe("formatCiTierSummary", () => {
  it("names the tier, the reason, and that nothing is gated", () => {
    const input = parseCiTierEnv(
      {
        CI_TIER_EVENT: "pull_request",
        CI_TIER_IS_DRAFT: "false",
        CI_TIER_BASE_REF: "dev",
      },
      ".github/workflows/ci.yml\n",
    )
    const summary = formatCiTierSummary(input, decideCiTier(input))
    expect(summary).toContain("advisory, #84 S2a — gates nothing")
    expect(summary).toContain("Tier: **full**")
    expect(summary).toContain("Unit (verify): always runs")
    expect(summary).toContain("1 changed file(s)")
  })
})
