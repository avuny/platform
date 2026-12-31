/**
 * Test-tier classifier guard (#300, parent #84).
 *
 * The tier contract in this package's README is a naming contract:
 * the suffix decides which runner may pick a file up, so a drifted
 * suffix silently moves a spec between tiers (a `*.spec.ts` is
 * vitest-visible but reads as Playwright; a `*.integration.test.ts`
 * runs in the default unit graph against fakes it was written to
 * avoid). This module classifies a repo-relative path against that
 * contract and names every drift shape with the cure, so the guard
 * script (`scripts/check-test-tiers.mjs`, wired into CI verify)
 * fails on new drift instead of letting it accumulate.
 *
 * - Unit — `*.test.ts` / `*.test.tsx` / `*.test.mjs`, vitest (or the
 *   node test rigs under `tests/`), fakes/no DB.
 * - Integration — `*.int.test.ts` only, real app + real Postgres via
 *   a `test:int` script, never in the default `test` graph.
 * - E2E — `*.e2e.ts` only (never `*.spec.ts`), Playwright, and only
 *   under an `e2e/` directory so the harness home is unambiguous.
 *
 * Allowlisted debt is named, never hidden: the jobs package's
 * `*.integration.test.ts` files predate the contract and are owned
 * by avuny-agent-015 / #140. They classify as `allowlisted-debt`,
 * not as clean integration tier, and a stale allowlist entry (file
 * renamed or deleted, entry left behind) is drift too — the
 * allowlist must shrink to zero, not fossilise.
 */

export type TestTierName = "unit" | "integration" | "e2e"

export type TestTierStatus =
  | "ok"
  | "allowlisted-debt"
  | "drift"
  | "not-a-test"

export interface TestTierClassification {
  path: string
  /** Tier the suffix claims; null when no tier can be claimed. */
  tier: TestTierName | null
  status: TestTierStatus
  reason: string
}

export interface TestTierAllowlistEntry {
  path: string
  owner: string
  issue: number
}

/**
 * Pre-contract integration files, owned elsewhere. Removing a file
 * without removing its entry (or adding a file without an entry)
 * fails the guard: this list only ever shrinks.
 */
export const TEST_TIER_ALLOWLIST: readonly TestTierAllowlistEntry[] = [
  {
    path: "packages/jobs/src/dispatcher.integration.test.ts",
    owner: "avuny-agent-015",
    issue: 140,
  },
  {
    path: "packages/jobs/src/postgres-job-queue.integration.test.ts",
    owner: "avuny-agent-015",
    issue: 140,
  },
  {
    path: "packages/jobs/src/postgres-outbox.integration.test.ts",
    owner: "avuny-agent-015",
    issue: 140,
  },
]

const UNIT = /\.test\.(ts|tsx|mjs)$/
const INTEGRATION = /\.int\.test\.ts$/
const E2E = /\.e2e\.ts$/
// One code-extension set for every drift shape, matching what the
// runners can discover (vitest/Playwright default discovery covers
// the JSX and CJS/MTS/CTS variants too): a drifted suffix must not
// evade the guard by changing only its extension (gate 8149524678 —
// `*.spec.jsx` / `*.e2e.test.jsx` previously fell through to
// not-a-test). The clean tier suffixes above stay narrower than
// this set on purpose: e.g. `*.test.jsx` is drift, not unit tier.
const CODE_EXT = "(?:ts|tsx|mts|cts|js|jsx|mjs|cjs)"
const SPEC = new RegExp(`\\.spec\\.${CODE_EXT}$`)
const INTEGRATION_DRIFT = new RegExp(
  `\\.integration(\\.test)?\\.${CODE_EXT}$`,
)
const HYBRID = new RegExp(
  `\\.(e2e\\.test|int|e2e\\.spec|int\\.spec)\\.${CODE_EXT}$`,
)
// Fallback for test-shaped names with no tier suffix. Scoped to the
// basename and to code extensions, so a fixture such as
// `fixtures/session.test.data.json` or a directory segment such as
// `foo.test/helpers.ts` is not drift — only a code file whose own
// name claims a tier segment without landing on a tier suffix is.
const TEST_SHAPED = new RegExp(
  `\\.(test|spec|e2e|int|integration)(\\.[^/]+)?\\.${CODE_EXT}$`,
)

function drift(
  path: string,
  tier: TestTierName | null,
  reason: string,
): TestTierClassification {
  return { path, tier, status: "drift", reason }
}

export function classifyTestFile(
  path: string,
  allowlist: readonly TestTierAllowlistEntry[] = TEST_TIER_ALLOWLIST,
): TestTierClassification {
  const entry = allowlist.find((candidate) => candidate.path === path)
  if (entry) {
    return {
      path,
      tier: "integration",
      status: "allowlisted-debt",
      reason:
        `pre-contract integration suffix, allowlisted debt owned by ` +
        `${entry.owner} (#${entry.issue}); rename to *.int.test.ts to clear`,
    }
  }
  if (SPEC.test(path)) {
    return drift(
      path,
      null,
      "*.spec.* is never a tier suffix (vitest would pick it up; " +
        "Playwright owns *.e2e.ts) — rename to *.test.ts or *.e2e.ts",
    )
  }
  if (INTEGRATION_DRIFT.test(path)) {
    return drift(
      path,
      "integration",
      "*.integration.test.* runs in the default unit graph — " +
        "rename to *.int.test.ts so only test:int picks it up",
    )
  }
  if (HYBRID.test(path)) {
    return drift(
      path,
      null,
      "hybrid tier suffix claims two runners — use exactly one of " +
        "*.test.ts (unit), *.int.test.ts (integration), *.e2e.ts (e2e)",
    )
  }
  if (INTEGRATION.test(path)) {
    return {
      path,
      tier: "integration",
      status: "ok",
      reason: "integration tier (*.int.test.ts, test:int only)",
    }
  }
  if (E2E.test(path)) {
    if (!/(^|\/)e2e\//.test(path)) {
      return drift(
        path,
        "e2e",
        "*.e2e.ts outside an e2e/ directory — move it under the " +
          "product's e2e/ harness home",
      )
    }
    return {
      path,
      tier: "e2e",
      status: "ok",
      reason: "e2e tier (*.e2e.ts under e2e/, Playwright)",
    }
  }
  if (/\.int\.test\./.test(path)) {
    return drift(
      path,
      "integration",
      "integration suffix is *.int.test.ts exactly — another extension " +
        "falls back into the default unit graph",
    )
  }
  if (UNIT.test(path)) {
    return {
      path,
      tier: "unit",
      status: "ok",
      reason: "unit tier (*.test.*, fakes/no DB)",
    }
  }
  if (TEST_SHAPED.test(path.split("/").pop() ?? path)) {
    return drift(
      path,
      null,
      "test-shaped name with no tier suffix — use *.test.ts, " +
        "*.int.test.ts or *.e2e.ts",
    )
  }
  return { path, tier: null, status: "not-a-test", reason: "not a test file" }
}

export interface TestTierCheck {
  ok: boolean
  classifications: TestTierClassification[]
  drift: TestTierClassification[]
  allowlistedDebt: TestTierClassification[]
  /** Allowlist entries with no matching path; only judged on a full tree. */
  staleAllowlist: TestTierAllowlistEntry[]
}

/**
 * Classify a path list. Pass `fullTree: true` when `paths` is the
 * whole repo (the guard script does): only then can a missing
 * allowlisted file be judged stale rather than merely unlisted.
 */
export function checkTestTierPaths(
  paths: readonly string[],
  options: {
    fullTree?: boolean
    allowlist?: readonly TestTierAllowlistEntry[]
  } = {},
): TestTierCheck {
  const allowlist = options.allowlist ?? TEST_TIER_ALLOWLIST
  const classifications = paths.map((path) => classifyTestFile(path, allowlist))
  const drifted = classifications.filter((c) => c.status === "drift")
  const staleAllowlist = options.fullTree
    ? allowlist.filter((entry) => !paths.includes(entry.path))
    : []
  return {
    ok: drifted.length === 0 && staleAllowlist.length === 0,
    classifications,
    drift: drifted,
    allowlistedDebt: classifications.filter(
      (c) => c.status === "allowlisted-debt",
    ),
    staleAllowlist,
  }
}
