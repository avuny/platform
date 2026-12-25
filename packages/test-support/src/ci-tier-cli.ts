import type { CiTierDecision, CiTierInput } from "./ci-tier.js"

/**
 * Environment adapter for the advisory CI-tier step (#84 S2a).
 *
 * The workflow passes GitHub event facts through `CI_TIER_*`
 * variables and the changed-file list as text; this module turns
 * them into a `CiTierInput` and renders the decision for the job
 * summary. Pure and unit-tested here so `scripts/ci-tier.mjs`
 * stays a thin shell: read env + file, print, exit 0.
 *
 * Advisory means advisory: the step reports the tier the rule
 * would choose and gates nothing. `verify` (unit lint / typecheck
 * / test) runs in every tier, exactly as `decideCiTier` promises.
 * Gating the expensive integration/e2e jobs on this decision is
 * #84 slice 4, once those jobs exist.
 */

const EVENTS = ["pull_request", "push", "workflow_dispatch", "schedule"] as const

export function parseCiTierEnv(
  env: Record<string, string | undefined>,
  filesText: string,
): CiTierInput {
  const event = EVENTS.find((candidate) => candidate === env.CI_TIER_EVENT)
  if (!event) {
    throw new Error(
      `CI_TIER_EVENT must be one of ${EVENTS.join(", ")}; got ${JSON.stringify(env.CI_TIER_EVENT)}`,
    )
  }
  return {
    event,
    isDraft: env.CI_TIER_IS_DRAFT === "true",
    baseRef: env.CI_TIER_BASE_REF || undefined,
    refName: env.CI_TIER_REF_NAME || undefined,
    files: filesText
      .split("\n")
      .map((file) => file.trim())
      .filter((file) => file.length > 0),
  }
}

export function formatCiTierSummary(
  input: CiTierInput,
  decision: CiTierDecision,
): string {
  const expensive = (runs: boolean) => (runs ? "would run" : "would wait")
  return [
    "### CI tier (advisory, #84 S2a — gates nothing)",
    "",
    `- Event: \`${input.event}\`${input.isDraft ? " (draft)" : ""}` +
      `${input.baseRef ? ` base \`${input.baseRef}\`` : ""}` +
      `${input.refName ? ` ref \`${input.refName}\`` : ""}` +
      `, ${input.files.length} changed file(s)`,
    `- Tier: **${decision.tier}** — ${decision.reason}`,
    `- Unit (verify): always runs. Integration: ${expensive(decision.integration)}; ` +
      `e2e: ${expensive(decision.e2e)} once those jobs exist (#84 S4).`,
    "",
  ].join("\n")
}
