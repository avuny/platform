/**
 * CI affected-resolution base (#84 CI cure, coordinator delta
 * `8224178271` on board #343).
 *
 * The defect this cures: `.github/workflows/ci.yml` runs the
 * affected lint/typecheck/test step with a hard-coded
 * `--filter='...[origin/dev]'`. On a pull request `origin/dev` is
 * the base, so affected resolution works. On a push to dev, HEAD
 * *is* `origin/dev`, the range is empty, turbo resolves 0
 * packages, and the step passes having run nothing — a green
 * check that proves no suite ran (interim rule, 009 `8223801537`:
 * a merge-commit green is not evidence of a test run).
 *
 * This module is the tested, non-workflow half of the cure: given
 * the event facts, it returns the turbo filter base to use, or
 * `full` when no trustworthy base exists. The one-line workflow
 * switch that consumes it is Khaled T3 (`.github/workflows/`
 * edits are owner-only); until that line lands this helper sits
 * ready and the interim rule stands.
 *
 * Resolution rules, fail-safe throughout:
 * - Pull request: `origin/<baseRef>`. No base ref, no filter —
 *   full suite, never a guessed base.
 * - Push: the event's before-sha, so the range covers exactly
 *   what the push introduced. A missing before-sha falls back to
 *   `HEAD^` (the last commit only — narrower, but real). A zero
 *   before-sha (branch creation / force push) or a malformed one
 *   is unreadable: full suite.
 * - Dispatch / schedule / anything else: full suite.
 *
 * `assertResolvedPackages` is the second half: a filter that
 * resolves zero packages on a diff with non-docs files is the
 * exact silent-empty failure above, so it fails loud instead of
 * passing empty. Docs-only diffs may legitimately resolve zero.
 */

export interface CiAffectedInput {
  event: "pull_request" | "push" | "workflow_dispatch" | "schedule"
  /** Pull request base branch. */
  baseRef?: string
  /** Push event before-sha (`github.event.before`). */
  beforeSha?: string
  /** Changed files, repo-relative. Empty = no diff known. */
  files: readonly string[]
}

export type CiAffectedResolution =
  | {
      mode: "filter"
      /** Git ref/sha the turbo affected range starts from. */
      base: string
      /** Ready-to-pass turbo filter, e.g. `...[origin/dev]`. */
      filter: string
      reason: string
    }
  | { mode: "full"; reason: string }

const ZERO_SHA = /^0+$/
const SHA = /^[0-9a-f]{7,64}$/i
// Only Markdown counts as docs: a code/config file that merely
// sits under docs/ must still fail loud on zero resolution.
const DOCS_ONLY = /\.md$/
const BASE_REF = /^[A-Za-z0-9][A-Za-z0-9._/-]*$/

function filter(base: string, reason: string): CiAffectedResolution {
  return { mode: "filter", base, filter: `...[${base}]`, reason }
}

export function resolveCiAffectedBase(
  input: CiAffectedInput,
): CiAffectedResolution {
  if (input.event === "pull_request") {
    if (!input.baseRef) {
      return { mode: "full", reason: "pull request without a base ref; no guessed base" }
    }
    if (!BASE_REF.test(input.baseRef) || input.baseRef.includes("..")) {
      return {
        mode: "full",
        reason: "pull request base ref is malformed; no guessed base",
      }
    }
    return filter(
      `origin/${input.baseRef}`,
      `pull request affected range from origin/${input.baseRef}`,
    )
  }

  if (input.event === "push") {
    const before = input.beforeSha?.trim()
    if (!before) {
      return filter("HEAD^", "push without a before-sha; last commit only")
    }
    if (ZERO_SHA.test(before) || !SHA.test(before)) {
      return {
        mode: "full",
        reason: "push before-sha is zero or malformed (unreadable); full suite",
      }
    }
    return filter(before, "push affected range from the event before-sha")
  }

  return { mode: "full", reason: `${input.event} runs the full suite` }
}

/**
 * Fail loud when affected resolution selected nothing for a diff
 * that contains code. Docs-only diffs may resolve zero packages;
 * an unknown (empty) diff resolving zero is also a failure,
 * because that is indistinguishable from the silent-empty defect
 * — the caller should have taken the `full` resolution instead.
 */
export function assertResolvedPackages(input: {
  files: readonly string[]
  resolvedCount: number
}): void {
  const files = input.files.filter((file) => file.length > 0)
  const nonDocs = files.filter((file) => !DOCS_ONLY.test(file))
  if (input.resolvedCount > 0) return
  if (files.length > 0 && nonDocs.length === 0) return
  throw new Error(
    files.length === 0
      ? "affected resolution selected 0 packages for an unknown diff; " +
          "run the full suite instead of passing empty"
      : `affected resolution selected 0 packages but ${nonDocs.length} ` +
          `non-docs file(s) changed (first: ${nonDocs[0]}); ` +
          "a green check that ran nothing is not evidence",
  )
}
