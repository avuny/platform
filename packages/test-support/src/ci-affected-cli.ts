import type { CiAffectedInput, CiAffectedResolution } from "./ci-affected.js"

/**
 * Environment adapter for the CI affected-resolution helper
 * (#84 CI cure). The workflow passes GitHub event facts through
 * `CI_AFFECTED_*` variables and the changed-file list as text;
 * this module turns them into a `CiAffectedInput` and renders
 * the resolution as shell-readable `key=value` lines, so
 * `scripts/ci-affected.mjs` stays a thin shell and the eventual
 * Khaled-T3 workflow line stays one line: eval the output, run
 * turbo with `$filter`, or run the full suite when `mode=full`.
 *
 * Pure and unit-tested here, in the `ci-tier-cli.ts` pattern.
 */

const EVENTS = ["pull_request", "push", "workflow_dispatch", "schedule"] as const

export function parseCiAffectedEnv(
  env: Record<string, string | undefined>,
  filesText: string,
): CiAffectedInput {
  const event = EVENTS.find((candidate) => candidate === env.CI_AFFECTED_EVENT)
  if (!event) {
    throw new Error(
      `CI_AFFECTED_EVENT must be one of ${EVENTS.join(", ")}; got ${JSON.stringify(env.CI_AFFECTED_EVENT)}`,
    )
  }
  return {
    event,
    baseRef: env.CI_AFFECTED_BASE_REF || undefined,
    beforeSha: env.CI_AFFECTED_BEFORE || undefined,
    files: filesText
      .split("\n")
      .map((file) => file.trim())
      .filter((file) => file.length > 0),
  }
}

export function formatCiAffectedResolution(
  resolution: CiAffectedResolution,
): string {
  const lines =
    resolution.mode === "filter"
      ? [
          "mode=filter",
          `base=${resolution.base}`,
          `filter=${resolution.filter}`,
        ]
      : ["mode=full"]
  lines.push(`reason=${resolution.reason}`)
  return lines.join("\n") + "\n"
}
