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
import { existsSync, readFileSync } from "node:fs"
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

// The schema-insert guard has the same problem one layer down: it protects every
// auth insert, and nothing protects it. Deleting the file leaves the auth suite
// green because the remaining tests still pass. This assertion is run by its own
// CI step, so removing the guard cannot silence it, and it is demonstrated red by
// moving the file away and green by putting it back.
const guardPath = join("packages", "auth", "src", "drizzle", "schema-insert-guard.test.ts")
const postgresWorkflow = readFileSync(join(root, ".github", "workflows", "postgres.yml"), "utf8")

describe("the schema-insert guard is present and invoked", () => {
  it("the guard test file exists", () => {
    assert.ok(existsSync(join(root, guardPath)), `missing ${guardPath}`)
  })

  it("a CI step runs the auth package tests that include it", () => {
    assert.ok(
      postgresWorkflow.includes("run: pnpm --filter @avuny/auth test"),
      "the postgres workflow must run the auth package tests",
    )
  })

  it("that step cannot fail softly", () => {
    const step = postgresWorkflow.slice(postgresWorkflow.indexOf("run: pnpm --filter @avuny/auth test"))
    assert.ok(!/continue-on-error:\s*true/.test(step), "the auth test step must not be allowed to fail softly")
  })
})

// A file that exists and a workflow line that says "test" still do not prove the
// guard is selected: changing the package script to exclude it, or appending an
// exclude to the workflow command, leaves both of the assertions above green.
// So the script itself is asserted, and the assertion is proved against a mutated
// script rather than trusted.
const authPackage = JSON.parse(readFileSync(join(root, "packages", "auth", "package.json"), "utf8"))
const authVitestConfig = readFileSync(join(root, "packages", "auth", "vitest.config.ts"), "utf8")

const assertSelectsGuard = (script) => {
  // `vitest run` with nothing after it runs the package's whole suite, which is
  // what selects this guard. An exclude, a project filter or a narrowed path all
  // fail, because each one can leave the guard out while the workflow line still
  // reads "test".
  assert.ok(/^vitest\s+run\s*$/.test(script.trim()), `the auth test script must be exactly "vitest run": "${script}"`)
}

describe("the auth test command selects the guard", () => {
  it("the package test script runs vitest and excludes nothing", () => {
    assertSelectsGuard(authPackage.scripts.test ?? "")
  })

  it("the vitest config does not exclude the guard", () => {
    assert.ok(!/exclude[\s\S]{0,200}schema-insert-guard/.test(authVitestConfig), "the vitest config must not exclude the guard")
  })

  it("the assertion rejects an exclusion, which is the mutation it guards against", () => {
    assert.throws(() => assertSelectsGuard("vitest run --exclude src/drizzle/schema-insert-guard.test.ts"))
    assert.throws(() => assertSelectsGuard("vitest run src/other.test.ts"))
  })
})

// F4: a broad glob can drop the guard without ever naming it. Matching the config
// for the guard's filename only catches the explicit case, so the guard path is
// evaluated against the include and exclude globs the way the runner would.
const globToRegExp = (glob) => {
  let out = "^"
  for (let index = 0; index < glob.length; index += 1) {
    const char = glob[index]
    if (char === "*") {
      if (glob[index + 1] === "*") {
        out += ".*"
        index += 1
        if (glob[index + 1] === "/") index += 1
      } else {
        out += "[^/]*"
      }
      continue
    }
    if ("\\^$.|?+()[]{}".includes(char)) out += `\\${char}`
    else out += char
  }
  return new RegExp(`${out}$`)
}

const globsNamed = (key) => {
  const match = new RegExp(`${key}\\s*:\\s*\\[([^\\]]*)\\]`).exec(authVitestConfig)
  if (!match) return null
  return [...match[1].matchAll(/["'`]([^"'`]+)["'`]/g)].map((hit) => hit[1])
}

const guardSelected = (relativePath, includes, excludes) => {
  const inside = includes === null ? true : includes.some((glob) => globToRegExp(glob).test(relativePath))
  const excluded = (excludes ?? []).some((glob) => globToRegExp(glob).test(relativePath))
  return inside && !excluded
}

describe("no glob can drop the guard from the run", () => {
  it("the vitest config's own globs select the guard", () => {
    const relative = "src/drizzle/schema-insert-guard.test.ts"
    assert.ok(
      guardSelected(relative, globsNamed("include"), globsNamed("exclude")),
      "the vitest include/exclude globs must select the schema-insert guard",
    )
  })

  it("the check rejects a broad exclusion that never names the guard", () => {
    const relative = "src/drizzle/schema-insert-guard.test.ts"
    assert.equal(guardSelected(relative, null, ["src/**"]), false)
    assert.equal(guardSelected(relative, null, ["**/*.pg.test.ts"]), true)
    assert.equal(guardSelected(relative, ["src/other/**"], null), false)
    assert.equal(guardSelected(relative, null, null), true)
  })
})
