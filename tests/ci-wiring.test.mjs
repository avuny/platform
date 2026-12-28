// The guard's merge-blocking wiring, asserted from outside the guard.
//
// The same assertion inside route-conventions.test.mjs cannot catch its own
// removal: that file only runs because the CI step it asserts exists. This file
// is run by its own CI step, so deleting the guard step leaves this one running
// and failing - which is the mutation the review skill asks for.
//
// Run it against a different workflow file with CI_WORKFLOW_PATH, which is how
// the mutation is demonstrated red and then green.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, it } from "node:test"

const root = process.cwd()
const workflowPath = process.env.CI_WORKFLOW_PATH ?? join(".github", "workflows", "ci.yml")
const workflow = readFileSync(join(root, workflowPath), "utf8")

const verifyJob = () => {
  const start = workflow.indexOf("  verify:")
  assert.ok(start !== -1, "the workflow has no verify job")
  // Postgres is its own workflow file in this repo, so the slice usually runs
  // to the end of ci.yml; if a postgres job is ever added here, stop there.
  const next = workflow.indexOf("  postgres")
  return workflow.slice(start, next > start ? next : undefined)
}

describe("the route-convention guard is wired into CI", () => {
  it("the verify job runs the guard command", () => {
    assert.ok(
      verifyJob().includes("run: pnpm check-route-conventions"),
      "the verify job must run pnpm check-route-conventions",
    )
  })

  it("the guard step cannot fail softly", () => {
    assert.ok(
      !/continue-on-error:\s*true/.test(verifyJob()),
      "the guard step must not be allowed to fail softly",
    )
  })

  it("this file is run by its own step, not by the step it asserts", () => {
    assert.ok(
      verifyJob().includes("node --test tests/ci-wiring.test.mjs"),
      "the wiring test needs its own CI step so removing the guard step cannot silence it",
    )
  })
})
