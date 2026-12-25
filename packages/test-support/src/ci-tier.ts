/**
 * CI tier rule, adapted from books `scripts/ci-tier.mjs`
 * (books `a5915c8f`; #1344/#1605 there) to platform's shape.
 *
 * The two shapes must not be confused:
 * 1. The merging head carries the full matrix. A ready pull request
 *    on dev/main, a push to main, a dispatch and the nightly schedule
 *    run every expensive tier, so the exact head that merges is the
 *    head that was proven.
 * 2. Iteration runs the affected tier. A draft pull request and a
 *    push to dev run only the expensive tiers the diff can plausibly
 *    break. Undrafting re-fires on the same head, so the full matrix
 *    still lands before merge.
 *
 * Classification fails safe: an unknown path, a shared package, a
 * workflow or root config change takes the full tier. A path only
 * earns the light tier by being named below.
 *
 * Slice 1 ships the rule as a tested pure function plus the proposal
 * in this package's README. It does not rewire `.github/workflows`
 * and must never weaken the existing `verify` job: unit lint /
 * typecheck / test run in every tier (`unit: true` always). Wiring
 * the expensive tiers is #84 slice 4, once integration/e2e jobs
 * exist to gate.
 */

export type CiTierName = "docs" | "draft-affected" | "dev-smoke" | "full"

export interface CiTierInput {
  event: "pull_request" | "push" | "workflow_dispatch" | "schedule"
  isDraft?: boolean
  /** Pull request base branch. */
  baseRef?: string
  /** Push branch. */
  refName?: string
  /** Changed files, repo-relative. Empty = no diff to classify. */
  files: readonly string[]
}

export interface CiTierDecision {
  tier: CiTierName
  /** Always true: the existing verify job is never tiered away. */
  unit: true
  integration: boolean
  e2e: boolean
  reason: string
}

const DOCS_ONLY = /^(docs\/|.*\.md$)/

/**
 * Paths whose proof while iterating is unit tests + typecheck.
 * The browser/integration suites still run on the ready head.
 * Named from platform's layout, mirroring books' light list
 * (web/landing/mobile + ui/sync/i18n/config packages).
 */
const LIGHT_PATH =
  /^(products\/[^/]+\/(web|mobile)\/|packages\/(ui|web-ui|mobile-ui|ui-tokens|i18n|lint-config|tsconfig)\/)/

function decide(
  tier: CiTierName,
  integration: boolean,
  e2e: boolean,
  reason: string,
): CiTierDecision {
  return { tier, unit: true, integration, e2e, reason }
}

function affected(files: readonly string[], tier: CiTierName): CiTierDecision {
  if (files.length === 0) {
    // No diff to classify (force push, first push, unreadable
    // before-sha): keep the full expensive tier, as books does.
    return decide(tier, true, true, "no diff to classify; fail safe to full")
  }
  const heavy = files.filter(
    (file) => !DOCS_ONLY.test(file) && !LIGHT_PATH.test(file),
  )
  if (heavy.length === 0) {
    return decide(
      tier,
      false,
      false,
      "only docs/light paths changed; expensive tiers wait for the ready head",
    )
  }
  return decide(
    tier,
    true,
    true,
    `paths can break integration/e2e (first: ${heavy[0]}); unclassified fails safe to full`,
  )
}

export function decideCiTier(input: CiTierInput): CiTierDecision {
  const files = input.files.filter((file) => file.length > 0)

  if (input.event === "pull_request") {
    if (files.length > 0 && files.every((file) => DOCS_ONLY.test(file))) {
      return decide("docs", false, false, "docs-only pull request")
    }
    if (input.isDraft) return affected(files, "draft-affected")
    if (input.baseRef === "dev" || input.baseRef === "main") {
      return decide("full", true, true, "ready pull request: merging head carries the full matrix")
    }
    // A ready pull request on another base is a stack: full
    // expensive tier, as books rules it.
    return decide("full", true, true, "ready pull request on a non-dev/main base (stack)")
  }

  if (input.event === "push" && input.refName === "dev") {
    return affected(files, "dev-smoke")
  }

  // Push to main, manual dispatch, nightly schedule: full matrix.
  return decide("full", true, true, `${input.event} runs the full matrix`)
}
