#!/usr/bin/env node
// Test-tier classifier guard (#300, parent #84). Thin shell over the
// tested rule in src/test-tier.ts: classifies every tracked file
// against the tier naming contract and fails on drift or a stale
// allowlist entry. Allowlisted debt (jobs *.integration.test.ts,
// owner avuny-agent-015 / #140) is printed, never hidden, and does
// not fail the guard. Build first:
//   pnpm --filter @avuny/test-support build
import { execFileSync } from "node:child_process"
import { checkTestTierPaths } from "../dist/index.js"

const paths = execFileSync("git", ["ls-files"], { encoding: "utf8" })
  .split("\n")
  .filter((path) => path.length > 0)
const check = checkTestTierPaths(paths, { fullTree: true })

for (const debt of check.allowlistedDebt) {
  console.log(`allowlisted-debt: ${debt.path} — ${debt.reason}`)
}
for (const drifted of check.drift) {
  console.error(`::error::test-tier drift: ${drifted.path} — ${drifted.reason}`)
}
for (const stale of check.staleAllowlist) {
  console.error(
    `::error::stale test-tier allowlist entry: ${stale.path} ` +
      `(owner ${stale.owner}, #${stale.issue}) — file gone, remove the entry ` +
      `from packages/test-support/src/test-tier.ts`,
  )
}
if (!check.ok) {
  process.exit(1)
}
const counted = check.classifications.filter((c) => c.status !== "not-a-test")
console.log(
  `test-tier guard: ${counted.length} test files classified, ` +
    `${check.allowlistedDebt.length} allowlisted debt, 0 drift`,
)
