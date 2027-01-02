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
import { YamlSubsetError, parseWorkflow } from "./workflow-yaml.mjs"

const root = process.cwd()
const workflowPath = process.env.CI_WORKFLOW_PATH ?? join(".github", "workflows", "ci.yml")
const workflow = readFileSync(join(root, workflowPath), "utf8")

// The workflow as a tree, for the same reason the sign-in assertion reads one: a
// line reader cannot see a job-level condition, a quoted key or an expression, and
// each of those stops the guard step while a text check reports it wired.
const ciWorkflow = parseWorkflow(workflow)

const verifyJob = () => {
  const job = ciWorkflow?.jobs?.verify
  assert.ok(job && typeof job === "object", "the workflow has no verify job")
  return job
}

const stepsRunning = (job, command) =>
  (Array.isArray(job?.steps) ? job.steps : []).filter(
    (step) => typeof step?.run === "string" && step.run.trim() === command,
  )

const assertNoCondition = (job, step, where) => {
  assert.ok(!Object.hasOwn(step, "if"), `the ${where} must be unconditional`)
  assert.ok(!Object.hasOwn(step, "continue-on-error"), `the ${where} must not be allowed to fail softly`)
  assert.ok(!Object.hasOwn(job, "if"), "the verify job itself must not be conditional")
  assert.ok(!Object.hasOwn(job, "continue-on-error"), "the verify job itself must not be allowed to fail softly")
}

describe("the route-convention guard is wired into CI", () => {
  it("the verify job runs the guard command", () => {
    const job = verifyJob()
    const steps = stepsRunning(job, "pnpm check-route-conventions")
    assert.equal(steps.length, 1, "the verify job must run pnpm check-route-conventions as exactly one step")
    assertNoCondition(job, steps[0], "guard step")
  })

  it("this file is run by its own step, not by the step it asserts", () => {
    const job = verifyJob()
    const steps = stepsRunning(job, "node --test tests/ci-wiring.test.mjs")
    assert.equal(
      steps.length,
      1,
      "the wiring test needs its own CI step so removing the guard step cannot silence it",
    )
    assertNoCondition(job, steps[0], "wiring step")
  })

  it("this file's own runner cannot be filtered out or skipped", () => {
    // The assertion runs inside verify, so it cannot catch verify being removed -
    // but it can catch the two ways verify stops running without being removed.
    const pullRequest = pullRequestShape(ciWorkflow)
    assert.ok(
      triggersOf(ciWorkflow).includes("pull_request"),
      "ci.yml must be triggered by pull_request at all",
    )
    assert.ok(
      pullRequest.ok,
      `ci.yml must be triggered for unfiltered pull requests - ${pullRequest.reason ?? "a filter can exclude this PR"}`,
    )
    assert.ok(runsOnEveryPullRequest(ciWorkflow), "the two halves together must say this workflow runs for a PR")
    assert.ok(
      !Object.hasOwn(verifyJob(), "needs"),
      "the verify job must not depend on another job, which can be skipped and take this test with it",
    )
    // Each mutation has to make the check refuse, and the fixture has to have
    // matched: a case that cannot build its input proves nothing.
    const onBlock = /(\non:\n  pull_request:\n  push:\n    branches: \[dev, main\]\n)/
    for (const [pattern, replacement] of [
      [onBlock, "\non:\n  push:\n    branches: [dev, main]\n"],
      [onBlock, "\non: push\n"],
      [onBlock, "\non: [push]\n"],
      [/(\n  pull_request:\n)/, "\n  pull_request:\n    branches: [main]\n"],
      [/(\n  pull_request:\n)/, "\n  pull_request: []\n"],
      [/(\n  verify:\n)/, "$1    needs: gate\n"],
    ]) {
      const text = workflow.replace(pattern, replacement)
      assert.notEqual(text, workflow, `the fixture must have matched: ${replacement}`)
      const doc = parseWorkflow(text)
      const canBeSkipped = !runsOnEveryPullRequest(doc) || Object.hasOwn(doc.jobs.verify, "needs")
      assert.ok(canBeSkipped, `the check must refuse this shape: ${replacement}`)
    }
  })

  it("refuses a job or step that is disabled or soft-failing, in any spelling", () => {
    const mutated = [
      [/(\n  verify:\n)/, "$1    if: false\n"],
      [/(\n  verify:\n)/, "$1    'if': ${{ false }}\n"],
      [/(\n  verify:\n)/, "$1    continue-on-error: ${{ true }}\n"],
      [/(\n  verify:\n)/, '$1    "continue-on-error": true\n'],
    ]
    for (const [pattern, replacement] of mutated) {
      const text = workflow.replace(pattern, replacement)
      assert.notEqual(text, workflow, `the fixture must have matched the verify job: ${replacement}`)
      const job = parseWorkflow(text).jobs.verify
      const step = stepsRunning(job, "pnpm check-route-conventions")[0]
      assert.throws(() => assertNoCondition(job, step, "guard step"), /must (be unconditional|not be allowed to fail softly|not be conditional)/)
    }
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
// Brace expansion first: `**/*.{test,spec}.?(c|m)[jt]s?(x)` is vitest's own
// default include, so a translator that cannot read braces cannot read the
// config it is meant to check.
const expandBraces = (glob) => {
  const match = /\{([^{}]*)\}/.exec(glob)
  if (!match) return [glob]
  const head = glob.slice(0, match.index)
  const tail = glob.slice(match.index + match[0].length)
  return match[1].split(",").flatMap((alternative) => expandBraces(`${head}${alternative}${tail}`))
}

const translateFragment = (fragment) => {
  let out = ""
  for (let index = 0; index < fragment.length; index += 1) {
    const char = fragment[index]
    if (char === "*") {
      if (fragment[index + 1] === "*") {
        out += ".*"
        index += 1
        if (fragment[index + 1] === "/") index += 1
      } else {
        out += "[^/]*"
      }
      continue
    }
    if (char === "?") {
      if (fragment[index + 1] === "(") {
        const close = fragment.indexOf(")", index + 2)
        const inner = fragment.slice(index + 2, close)
        out += `(?:${inner})?`
        index = close
        continue
      }
      out += "[^/]"
      continue
    }
    if (char === "[") {
      const close = fragment.indexOf("]", index + 1)
      out += fragment.slice(index, close + 1)
      index = close
      continue
    }
    if ("\\^$.|+()".includes(char)) out += `\\${char}`
    else out += char
  }
  return out
}

const globToRegExp = (glob) => new RegExp(`^${expandBraces(glob).map(translateFragment).join("|")}$`)

// Reading the test block as a closed grammar, not as a search for a spelling.
//
// Four spellings of "excluded" have slipped past a search for `exclude:` - a quoted
// key, a spread, a delegated export, and now a shorthand or computed property
// (`{ exclude }`, `{ ["exclude"]: [...] }`), which contains no `exclude:` text at all
// and read as "nothing excluded" (advisory review 8306111280). Each cure was a rule
// and the next pass found the next spelling, which is the signature of a search
// rather than a parse.
//
// So the block is parsed now. Every property must be `name: <literal>` with a plain
// identifier name and a literal value; shorthand, a computed key, a spread, an
// identifier value and a nested object all read as present-but-unreadable, and an
// unreadable config fails the selection. A config this reader does not accept fails
// loudly instead of being assumed harmless.
// Only quote characters are literals here. A backtick is a template: the reader
// cannot evaluate `${...}`, and accepting the raw text let `exclude:
// [`${excludedDir}/**`]` read as a glob that matches nothing while Vitest
// evaluated it to `src/drizzle/**` and excluded the suite (dual review
// 6589985250, reproduced by run). Templates fail closed.
const quotedScalar = /^(?:"[^"]*"|'[^']*')$/
const plainScalar = /^(?:-?\d+(?:\.\d+)?|true|false|null)$/

// A literal value is a quoted string, a number, a boolean, null, or an array whose
// items are all quoted strings. `[skipPatterns]` is an identifier, not a literal, so
// it is not accepted here.
const literalValue = (value) => {
  if (quotedScalar.test(value) || plainScalar.test(value)) return true
  if (!/^\[[\s\S]*\]$/.test(value)) return false
  const inner = value.slice(1, -1).trim()
  if (inner === "") return true
  return inner.split(",").every((item) => quotedScalar.test(item.trim()))
}

const literalEntry = /^\s*([A-Za-z_$][\w$]*)\s*:\s*([\s\S]+?)\s*$/

// Comments are not properties and not a place to find the block. The real config
// documents itself inside its test block, so a comment has to be skipped rather
// than parsed as a property; and because the block is located by text, a comment
// that mentions `test:` with a braced block above the export used to shadow the
// real one - the reader answered "nothing excluded" while the suite was excluded
// (external pass 8307128691, reproduced by run). So comments are stripped first,
// then the block is located. Both comment forms, because `/* */` is the same
// shadow spelled differently.
const withoutLineComments = (text) => {
  let out = ""
  let quote = null
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index]
    if (quote) {
      out += character
      if (character === quote) quote = null
      continue
    }
    if (character === '"' || character === "'" || character === "`") {
      quote = character
      out += character
      continue
    }
    if (character === "/" && text[index + 1] === "/") {
      while (index < text.length && text[index] !== "\n") index += 1
      out += "\n"
      continue
    }
    if (character === "/" && text[index + 1] === "*") {
      index += 2
      while (index < text.length && !(text[index] === "*" && text[index + 1] === "/")) index += 1
      index += 1
      out += " "
      continue
    }
    out += character
  }
  return out
}

const balancedBody = (text, start) => {
  let depth = 0
  let quote = null
  for (let index = start; index < text.length; index += 1) {
    const character = text[index]
    if (quote) {
      if (character === quote) quote = null
      continue
    }
    if (character === '"' || character === "'" || character === "`") {
      quote = character
      continue
    }
    if (character === "{") depth += 1
    else if (character === "}") {
      depth -= 1
      if (depth === 0) return text.slice(start + 1, index)
    }
  }
  return null
}

// Entries are separated by a comma or a newline at depth zero; an array or object
// value spans lines and stays one entry.
const splitEntries = (body) => {
  const parts = []
  let depth = 0
  let quote = null
  let current = ""
  for (const character of body) {
    if (quote) {
      current += character
      if (character === quote) quote = null
      continue
    }
    if (character === '"' || character === "'" || character === "`") {
      quote = character
      current += character
      continue
    }
    if (character === "{" || character === "[") depth += 1
    if (character === "}" || character === "]") depth -= 1
    if ((character === "," || character === "\n") && depth === 0) {
      parts.push(current)
      current = ""
      continue
    }
    current += character
  }
  parts.push(current)
  return parts.filter((part) => part.trim() !== "")
}

const testProperties = (config) => {
  // Comments first: the block is found by text, so a comment above the export that
  // mentions `test:` with a braced block would otherwise be found instead of the
  // real one, and "nothing excluded" is the answer that lets an exclusion through.
  const source = withoutLineComments(config)
  const at = source.indexOf("test:")
  if (at === -1) return { readable: true, entries: [] }
  const open = source.indexOf("{", at + "test:".length)
  if (open === -1 || source.slice(at + "test:".length, open).trim() !== "") {
    return { readable: false, entries: [] }
  }
  const body = balancedBody(source, open)
  if (body === null) return { readable: false, entries: [] }
  const entries = []
  const seen = new Set()
  for (const part of splitEntries(withoutLineComments(body))) {
    const entry = literalEntry.exec(part)
    if (!entry || !literalValue(entry[2])) return { readable: false, entries: [] }
    // A repeated property is not a config this reader can answer for: JavaScript
    // keeps the last value, and reading the first certified the wrong one
    // (dual review 6589985250, reproduced by run).
    if (seen.has(entry[1])) return { readable: false, entries: [] }
    seen.add(entry[1])
    entries.push({ name: entry[1], value: entry[2] })
  }
  return { readable: true, entries }
}

const globsNamed = (key, config = authVitestConfig) => {
  // A config whose default export is not an object literal is not this file's answer:
  // `export default defineConfig(base)` hands the decision to another file.
  if (!/export\s+default\s+(?:defineConfig\s*\(\s*)?\{/.test(config)) return { present: true, globs: null }
  // A spread anywhere is another file's answer too, and it is caught before the block
  // is read because a spread inside the export can hide a whole test block.
  if (/\.\.\./.test(config.replace(/["'`][^"'`]*["'`]/g, '""'))) return { present: true, globs: null }
  const { readable, entries } = testProperties(config)
  if (!readable) return { present: true, globs: null }
  const entry = entries.find((candidate) => candidate.name === key)
  if (!entry) return { present: false, globs: null }
  return { present: true, globs: [...entry.value.matchAll(/["'`]([^"'`]*)["'`]/g)].map((hit) => hit[1]) }
}

// Vitest's own defaults, so an absent key is checked rather than skipped.
const VITEST_DEFAULT_INCLUDE = ["**/*.{test,spec}.?(c|m)[jt]s?(x)"]

// Fails closed: a config that is absent, or a key whose value is not a literal
// array this can read, is a failure rather than a pass. Silence is not proof that
// nothing is excluded.
const guardSelected = (relativePath, includeKey, excludeKey, configPresent = true) => {
  if (!configPresent) return false
  if (includeKey.present && includeKey.globs === null) return false
  if (excludeKey.present && excludeKey.globs === null) return false
  const includes = includeKey.present ? includeKey.globs : VITEST_DEFAULT_INCLUDE
  const excludes = excludeKey.present ? excludeKey.globs : []
  const inside = includes.some((glob) => globToRegExp(glob).test(relativePath))
  const excluded = excludes.some((glob) => globToRegExp(glob).test(relativePath))
  return inside && !excluded
}

const GUARD_RELATIVE = "src/drizzle/schema-insert-guard.test.ts"
const SIGNIN_RELATIVE = "src/drizzle/signin-unverified.pg.test.ts"

describe("no glob can drop the guard from the run", () => {
  it("the vitest config's own globs select the guard", () => {
    assert.ok(
      guardSelected(GUARD_RELATIVE, globsNamed("include"), globsNamed("exclude"), true),
      "the vitest include/exclude globs must select the schema-insert guard",
    )
  })

  it("reads brace expansion, optional groups and character classes the way vitest does", () => {
    const cases = [
      ["**/*.{test,spec}.?(c|m)[jt]s?(x)", "src/drizzle/schema-insert-guard.test.ts", true],
      ["**/*.{test,spec}.?(c|m)[jt]s?(x)", "src/a.spec.mts", true],
      ["**/*.{test,spec}.?(c|m)[jt]s?(x)", "src/a.ts", false],
      ["src/**/*.test.ts", "src/drizzle/schema-insert-guard.test.ts", true],
      ["src/*.test.ts", "src/drizzle/schema-insert-guard.test.ts", false],
    ]
    for (const [glob, path, expected] of cases) {
      assert.equal(globToRegExp(glob).test(path), expected, `${glob} against ${path}`)
    }
  })

  it("rejects a broad exclusion that never names the guard", () => {
    const none = { present: false, globs: null }
    const excludes = (globs) => ({ present: true, globs })
    assert.equal(guardSelected(GUARD_RELATIVE, none, excludes(["src/**"])), false)
    assert.equal(guardSelected(GUARD_RELATIVE, none, excludes(["**/*.pg.test.ts"])), true)
    assert.equal(guardSelected(GUARD_RELATIVE, { present: true, globs: ["src/other/**"] }, none), false)
    assert.equal(guardSelected(GUARD_RELATIVE, none, none), true)
  })

  it("fails closed when the config or a key cannot be read", () => {
    const none = { present: false, globs: null }
    const unreadable = { present: true, globs: null }
    assert.equal(guardSelected(GUARD_RELATIVE, none, none, false), false, "absent config must fail")
    assert.equal(guardSelected(GUARD_RELATIVE, unreadable, none), false, "unreadable include must fail")
    assert.equal(guardSelected(GUARD_RELATIVE, none, unreadable), false, "unreadable exclude must fail")
  })
})

// The sign-in Postgres suite is `describe.skipIf(!DATABASE_URL)`: deleting the
// env block, or renaming the step, turns every case into a skip while the job
// stays green, and the suite cannot report that about itself. This asserts the
// wiring the suite depends on, from outside it.
const postgresWorkflowText = readFileSync(join(root, ".github", "workflows", "postgres.yml"), "utf8")
const signinSuite = readFileSync(join(root, "packages", "auth", "src", "drizzle", "signin-unverified.pg.test.ts"), "utf8")

const AUTH_COMMAND = "pnpm --filter @avuny/auth test"

// The workflow as a tree, not as lines. Every bypass the line reader lost to was a
// place where a line is not a node: a quoted key, a space before a colon, a
// condition inline on a dash line, a nested `env.run` that reads like a step
// command, an empty block scalar that looks like a value. tests/workflow-yaml.mjs
// parses the subset these workflows use and refuses the rest.
const nonEmpty = (value) => typeof value === "string" && value.trim().length > 0

// An expression is not a value this guard can prove: `${{ '' }}` is non-empty as
// source text and empty at runtime, which skips the suite while the guard passes.
const isExpression = (value) => typeof value === "string" && /\$\{\{/.test(value)

// What the step's process actually receives: a step-level env overrides the job's,
// so precedence decides the value, not an OR of the two scopes.
const effectiveEnv = (job, step, name) => {
  if (step?.env && typeof step.env === "object" && Object.hasOwn(step.env, name)) return step.env[name]
  if (job?.env && typeof job.env === "object" && Object.hasOwn(job.env, name)) return job.env[name]
  return undefined
}

// A pull_request trigger with filters is not a trigger for every PR: `branches`,
// `paths` or `types` can exclude a dev-targeted PR while the job still looks wired.
// The pull_request configuration has to be null or a mapping. An array or a scalar
// is not the documented shape, and reading either as "no filters" accepted a
// trigger the runner would not honour.
const pullRequestShape = (doc) => {
  const on = doc?.on
  if (!on || typeof on !== "object" || Array.isArray(on)) return { ok: true, filters: [] }
  if (!Object.hasOwn(on, "pull_request")) return { ok: false, reason: "there is no pull_request event" }
  const event = on.pull_request
  if (event === null || event === undefined) return { ok: true, filters: [] }
  if (Array.isArray(event)) return { ok: false, reason: "pull_request is an array, not an event configuration" }
  if (typeof event !== "object") return { ok: false, reason: "pull_request is a scalar, not an event configuration" }
  return { ok: Object.keys(event).length === 0, filters: Object.keys(event) }
}

// The whole question in one place, because the two halves answer it together: a
// workflow is only wired for PRs if the event list carries pull_request (a scalar
// `on: push` or an array without it carries nothing) and its configuration is an
// unfiltered mapping.
const runsOnEveryPullRequest = (doc) => triggersOf(doc).includes("pull_request") && pullRequestShape(doc).ok

const triggersOf = (doc) => {
  const on = doc?.on
  if (typeof on === "string") return [on]
  if (Array.isArray(on)) return on
  if (on && typeof on === "object") return Object.keys(on)
  return []
}

const postgresJob = (workflowText) => {
  const doc = parseWorkflow(workflowText)
  const jobs = doc?.jobs
  assert.ok(jobs && typeof jobs === "object", "the workflow must have a jobs mapping")
  const matching = Object.keys(jobs).filter((key) => key === "postgres")
  assert.equal(matching.length, 1, "the workflow must have exactly one postgres job")
  return jobs.postgres
}

// Factored so a mutation can be handed to it and expected to throw, which is what
// makes the mutation cases prove the assertion rather than re-run its regex.
const assertSigninWiring = (workflowText) => {
  const doc = parseWorkflow(workflowText)
  const job = postgresJob(workflowText)
  const steps = Array.isArray(job?.steps) ? job.steps : []
  // A step is identified by its own `run` property, not by a line that looks like
  // one: a step may legally carry an environment variable called `run`, and that
  // is a different node.
  const authSteps = steps.filter((step) => step && typeof step.run === "string" && step.run.trim() === AUTH_COMMAND)
  assert.equal(authSteps.length, 1, "the postgres job must run the auth tests as exactly one step command")
  const step = authSteps[0]
  const databaseUrl = effectiveEnv(job, step, "DATABASE_URL")
  assert.ok(
    nonEmpty(databaseUrl) && !isExpression(databaseUrl),
    "the auth test step must receive a non-empty DATABASE_URL - a step env overrides the job env, and an expression is not a value this guard can prove",
  )
  // And the job has to be scheduled for a pull request at all, with nothing above
  // it that could skip it: a valid job that never runs proves nothing.
  assert.ok(
    triggersOf(doc).includes("pull_request"),
    "the postgres workflow must be triggered by pull_request, or this job never runs on a PR",
  )
  assert.ok(
    !Object.hasOwn(job, "needs"),
    "the postgres job must not depend on another job, which can be skipped and take this one with it",
  )
  const pullRequest = pullRequestShape(doc)
  assert.ok(
    pullRequest.ok,
    `the pull_request trigger must be an unfiltered event configuration - ${pullRequest.reason ?? "branches, paths or types can exclude this PR while the job still looks wired"}`,
  )
  // A key that is absent is absent, whatever spelling it would have had: the
  // parser resolves quotes, spacing and the dash line, and refuses the syntax it
  // cannot resolve.
  assert.ok(!Object.hasOwn(step, "if"), "the auth step must be unconditional")
  assert.ok(!Object.hasOwn(step, "continue-on-error"), "the auth step must not be allowed to fail softly")
  assert.ok(!Object.hasOwn(job, "if"), "the postgres job itself must not be conditional")
  assert.ok(!Object.hasOwn(job, "continue-on-error"), "the postgres job itself must not be allowed to fail softly")
}

describe("the sign-in Postgres suite cannot be silently skipped", () => {
  it("the suite skips only on a missing DATABASE_URL", () => {
    assert.ok(
      /const url = process\.env\.DATABASE_URL;\s*\nconst withDatabase = url \? describe : describe\.skip;/.test(signinSuite),
      "the suite must be guarded on DATABASE_URL and nothing else",
    )
  })

  it("the auth step sees a non-empty DATABASE_URL and is not disabled", () => {
    assertSigninWiring(postgresWorkflowText)
  })

  it("vitest selects this file", () => {
    assert.ok(
      guardSelected(SIGNIN_RELATIVE, globsNamed("include"), globsNamed("exclude"), true),
      "the vitest include/exclude globs must select the sign-in suite",
    )
  })

  it("the assertion fails on a workflow whose postgres job has no env block", () => {
    const withoutEnv = postgresWorkflowText.replace(/\n\s*DATABASE_URL:[^\n]*/, "\n")
    assert.throws(() => assertSigninWiring(withoutEnv), /non-empty DATABASE_URL/)
  })

  it("the assertion fails on an empty DATABASE_URL, which still skips the suite", () => {
    const empty = postgresWorkflowText.replace(/(\n\s*DATABASE_URL:)\s*[^\n]*/, "$1\n")
    assert.throws(() => assertSigninWiring(empty), /non-empty DATABASE_URL/)
  })

  it("the assertion fails when the env belongs to another job", () => {
    const moved = postgresWorkflowText
      .replace(/\n\s*DATABASE_URL:[^\n]*/, "")
      .replace(/^jobs:\s*$/m, "jobs:\n  other:\n    runs-on: ubuntu-latest\n    env:\n      DATABASE_URL: postgres://example/ci")
    assert.throws(() => assertSigninWiring(moved), /non-empty DATABASE_URL/)
  })

  it("the assertion fails when the auth step is conditional, in any spelling", () => {
    for (const condition of ["if: false", "if: ${{ false }}"]) {
      const disabled = postgresWorkflowText.replace(/(\n\s*run: pnpm --filter @avuny\/auth test)/, `\n        ${condition}$1`)
      assert.throws(() => assertSigninWiring(disabled), /must be unconditional/)
    }
  })

  it("the assertion fails when the auth step is allowed to fail softly, in any spelling", () => {
    for (const flag of ["continue-on-error: true", "continue-on-error: ${{ true }}"]) {
      const soft = postgresWorkflowText.replace(/(\n\s*run: pnpm --filter @avuny\/auth test)/, `\n        ${flag}$1`)
      assert.throws(() => assertSigninWiring(soft), /fail softly/)
    }
  })

  it("the assertion fails when the postgres job itself is conditional, in any spelling", () => {
    // Outside the auth step, where a step-only check cannot see it: a job-level
    // `if:` skips the job, and a skipped required check reports success.
    for (const condition of ["if: false", "if: ${{ false }}"]) {
      const disabled = postgresWorkflowText.replace(/(\n  postgres:\n)/, `$1    ${condition}\n`)
      assert.throws(() => assertSigninWiring(disabled), /the postgres job itself must not be conditional/)
    }
  })

  it("the assertion fails when the postgres job itself may fail softly, in any spelling", () => {
    for (const flag of ["continue-on-error: true", "continue-on-error: ${{ true }}"]) {
      const soft = postgresWorkflowText.replace(/(\n  postgres:\n)/, `$1    ${flag}\n`)
      assert.throws(() => assertSigninWiring(soft), /the postgres job itself must not be allowed to fail softly/)
    }
  })

  it("the assertion fails when a control key is written with quotes, at either level", () => {
    // YAML resolves `"if": false` to the same key as `if: false` and the runner
    // applies the same semantics, so a guard that reads only the bare spelling
    // has a one-character bypass. Quoting is a spelling, not a new scope.
    const quotedJob = postgresWorkflowText.replace(/(\n  postgres:\n)/, '$1    "if": false\n')
    assert.throws(() => assertSigninWiring(quotedJob), /the postgres job itself must not be conditional/)
    const quotedJobSoft = postgresWorkflowText.replace(/(\n  postgres:\n)/, "$1    'continue-on-error': true\n")
    assert.throws(() => assertSigninWiring(quotedJobSoft), /the postgres job itself must not be allowed to fail softly/)
    const quotedStep = postgresWorkflowText.replace(
      /(\n\s*run: pnpm --filter @avuny\/auth test)/,
      '\n        "if": false$1',
    )
    assert.throws(() => assertSigninWiring(quotedStep), /the auth step must be unconditional/)
    const quotedStepSoft = postgresWorkflowText.replace(
      /(\n\s*run: pnpm --filter @avuny\/auth test)/,
      "\n        'continue-on-error': true$1",
    )
    assert.throws(() => assertSigninWiring(quotedStepSoft), /the auth step must not be allowed to fail softly/)
  })

  it("the assertion fails when a control key is spelled with space before the colon, at either level", () => {
    // `if : false` and `"if" : false` are the same mapping key to a YAML reader
    // and the same condition to the runner. A regex that demands the colon
    // straight after the key reads neither of them.
    for (const spelled of ["if : false", '"if" : false']) {
      const jobLevel = postgresWorkflowText.replace(/(\n  postgres:\n)/, `$1    ${spelled}\n`)
      assert.throws(() => assertSigninWiring(jobLevel), /the postgres job itself must not be conditional/)
      const stepLevel = postgresWorkflowText.replace(
        /(\n\s*run: pnpm --filter @avuny\/auth test)/,
        `\n        ${spelled}$1`,
      )
      assert.throws(() => assertSigninWiring(stepLevel), /the auth step must be unconditional/)
    }
    for (const spelled of ["continue-on-error : true", "'continue-on-error' : true"]) {
      const jobLevel = postgresWorkflowText.replace(/(\n  postgres:\n)/, `$1    ${spelled}\n`)
      assert.throws(() => assertSigninWiring(jobLevel), /the postgres job itself must not be allowed to fail softly/)
      const stepLevel = postgresWorkflowText.replace(
        /(\n\s*run: pnpm --filter @avuny\/auth test)/,
        `\n        ${spelled}$1`,
      )
      assert.throws(() => assertSigninWiring(stepLevel), /the auth step must not be allowed to fail softly/)
    }
  })

  it("the assertion fails when a condition sits inline on the step's own dash line", () => {
    // `- if: false` is the step's key to the runner, but the dash came first for a
    // reader that looked for the key immediately after the whitespace.
    for (const spelled of ["if: false", "continue-on-error: true"]) {
      const inline = postgresWorkflowText.replace(
        /(\n\s*)- name: Auth store races against the migrated database/,
        `$1- ${spelled}\n$1  name: Auth store races against the migrated database`,
      )
      assert.notEqual(inline, postgresWorkflowText, "the fixture must have matched the auth step")
      assert.throws(
        () => assertSigninWiring(inline),
        /the auth step must (be unconditional|not be allowed to fail softly)/,
      )
    }
  })

  it("a shell glob in a run string is not mistaken for an anchor or alias", () => {
    // The refusal is for YAML the reader cannot resolve, not for any line with an
    // asterisk on it: a glob is text the runner passes to a shell.
    const glob = postgresWorkflowText.replace(
      /(\n      - name: Auth store races against the migrated database)/,
      "\n      - name: cleanup\n        run: rm -f *tmp$1",
    )
    assert.notEqual(glob, postgresWorkflowText, "the fixture must have matched a step")
    assertSigninWiring(glob)
  })

  it("the assertion fails on YAML it cannot follow, rather than passing it", () => {
    // `<<: *skip` copies a condition in from elsewhere in the file, where a line
    // reader never looks. Failing loudly is the only honest answer: the parsed
    // assertion owns this syntax, and a silent pass is the one outcome that
    // cannot be recovered from.
    const merged = postgresWorkflowText.replace(/(\n  postgres:\n)/, "$1    <<: *skip\n")
    assert.throws(() => assertSigninWiring(merged), /a merge key/)
  })

  it("the assertion fails when DATABASE_URL sits on a sibling step above the auth step", () => {
    // Above, not below: a file-order check would see a key before the run line and
    // pass, while the scoped check correctly throws. Below the auth step the old
    // reader fails the fixture too, so the case would not separate them.
    const lines = postgresWorkflowText.split("\n")
    const runAt = lines.findIndex((line) => /^\s*run:\s*pnpm --filter @avuny\/auth test\s*$/.test(line))
    let markerAt = runAt
    while (markerAt > 0 && !/^\s*- /.test(lines[markerAt])) markerAt -= 1
    const withSibling = [
      ...lines.slice(0, markerAt),
      "      - name: unrelated",
      "        env:",
      "          DATABASE_URL: postgres://example/ci",
      "        run: echo hi",
      ...lines.slice(markerAt),
    ].join("\n")
    const withoutJobEnv = withSibling.replace(/\n\s*DATABASE_URL:[^\n]*/, "")
    assert.throws(() => assertSigninWiring(withoutJobEnv), /non-empty DATABASE_URL/)
  })

  it("a commented copy of the command beside the real one changes nothing", () => {
    const commented = postgresWorkflowText.replace(
      /(\n\s*run: pnpm --filter @avuny\/auth test)/,
      "\n        # run: pnpm --filter @avuny/auth test$1",
    )
    assertSigninWiring(commented)
  })

  it("the assertion fails when the real run line is replaced by a comment", () => {
    // The discriminating direction: with only a commented copy left, a reader that
    // matched the command as a substring would still find it and pass.
    const commentOnly = postgresWorkflowText.replace(
      /(\n\s*)run: pnpm --filter @avuny\/auth test/,
      "$1# run: pnpm --filter @avuny/auth test",
    )
    assert.throws(() => assertSigninWiring(commentOnly), /must run the auth tests/)
  })

  it("a quoted empty DATABASE_URL counts as unset", () => {
    for (const empty of ['""', "''"]) {
      const quoted = postgresWorkflowText.replace(/(\n\s*DATABASE_URL:)\s*[^\n]*/, `$1 ${empty}`)
      assert.throws(() => assertSigninWiring(quoted), /non-empty DATABASE_URL/)
    }
  })

  it("the assertion fails on a duplicated postgres job key", () => {
    const duplicated = postgresWorkflowText.replace(/^jobs:\s*$/m, "jobs:\n  postgres:\n    runs-on: ubuntu-latest")
    assert.throws(() => assertSigninWiring(duplicated), /a duplicate key postgres/)
  })

  it("the selection check rejects a vitest exclusion of this file", () => {
    assert.equal(guardSelected(SIGNIN_RELATIVE, { present: false, globs: null }, { present: true, globs: ["src/drizzle/**"] }), false)
  })
})

// The reader underneath the wiring assertion. It parses a small subset and refuses
// the rest, so the two directions are both tested: what it must read, and what it
// must refuse rather than guess at.
describe("the workflow reader", () => {
  it("parses this repo's postgres workflow into the shape the assertion needs", () => {
    const doc = parseWorkflow(postgresWorkflowText)
    const job = doc.jobs.postgres
    assert.equal(typeof job, "object")
    assert.ok(Array.isArray(job.steps) && job.steps.length > 0, "steps must be a sequence")
    assert.equal(typeof job.services.postgres.options, "string")
    assert.ok(job.services.postgres.options.includes("pg_isready"), "a folded block scalar is a value, not a set of keys")
    const auth = job.steps.filter((step) => typeof step.run === "string" && step.run.trim() === AUTH_COMMAND)
    assert.equal(auth.length, 1)
    assert.equal(typeof auth[0].name, "string")
  })

  it("resolves an empty block scalar to the empty string, which is what skips the suite", () => {
    for (const indicator of ["|", ">-", "|", ">+"]) {
      const empty = postgresWorkflowText.replace(/(\n      DATABASE_URL:)[^\n]*/, `$1 ${indicator}`)
      assert.notEqual(empty, postgresWorkflowText, "the fixture must have matched the env value")
      assert.throws(() => assertSigninWiring(empty), /non-empty DATABASE_URL/)
    }
  })

  it("does not let a nested env.run impersonate the auth step", () => {
    const decoy = "\n      - name: decoy\n        env:\n          run: pnpm --filter @avuny/auth test\n        run: echo decoy"
    const withDecoy = postgresWorkflowText.replace(
      /(\n      - name: Auth store races against the migrated database)/,
      `${decoy}$1`,
    )
    // A decoy on its own is harmless: the real step is still the only match.
    assertSigninWiring(withDecoy)
    // The bypass was a decoy that hid a conditional real step. It cannot hide now.
    const hidden = withDecoy.replace(
      /(\n      - name: Auth store races against the migrated database)/,
      "$1\n        if: false",
    )
    assert.throws(() => assertSigninWiring(hidden), /the auth step must be unconditional/)
  })

  it("refuses the YAML it cannot resolve instead of reading past it", () => {
    const cases = [
      [/(\n    runs-on:)[^\n]*/, "$1 &runner ubuntu-latest", /an anchor or alias/],
      [/(\n    runs-on:)[^\n]*/, "$1 *runner", /an anchor or alias/],
      [/(\n  postgres:\n)/, '$1    "<<": *base\n', /a merge key/],
      [/(\n    env:\n)/, "$1      CONFIG: { a: { b: 1 } }\n", /a nested flow collection/],
      [/(\n  postgres:\n)/, "$1\ttimeout-minutes: 5\n", /tab indentation/],
    ]
    for (const [pattern, replacement, expected] of cases) {
      const mutated = postgresWorkflowText.replace(pattern, replacement)
      assert.notEqual(mutated, postgresWorkflowText, `the fixture must have matched: ${replacement}`)
      assert.throws(() => parseWorkflow(mutated), expected, `the parser must refuse: ${replacement}`)
      assert.throws(() => assertSigninWiring(mutated), expected, `the assertion must refuse: ${replacement}`)
    }
    assert.throws(() => parseWorkflow(`${postgresWorkflowText}\n---\nsecond: document\n`), /a second document/)
  })

  it("refuses an anchored or tagged key, which YAML would resolve to the bare key", () => {
    // `&a if: false` is the key `if` to a YAML reader and to the runner. A reader
    // that keeps "&a if" as a key is reading a different document from the one that
    // runs, which is the bypass this refusal exists to close.
    for (const keyed of ["&a if: false", "!condition if: false"]) {
      const mutated = postgresWorkflowText.replace(
        /(\n      - name: Auth store races against the migrated database)/,
        `$1\n        ${keyed}`,
      )
      assert.notEqual(mutated, postgresWorkflowText, "the fixture must have matched the auth step")
      assert.throws(() => parseWorkflow(mutated), /an anchor or alias|a tag/)
      assert.throws(() => assertSigninWiring(mutated), /an anchor or alias|a tag/)
    }
  })

  it("refuses a nested sequence item instead of reading it as a string", () => {
    const nested = postgresWorkflowText.replace(
      /(\n    env:\n)/,
      "$1      - - nested\n",
    )
    assert.notEqual(nested, postgresWorkflowText, "the fixture must have matched the job env")
    assert.throws(() => parseWorkflow(nested), /a nested sequence/)
  })

  it("asserts the effective DATABASE_URL, not whichever scope happens to be set", () => {
    // A step-level env overrides the job's, so an empty value on the step wins even
    // though the job-level literal is fine. An expression is not a value this guard
    // can prove: `${{ '' }}` is non-empty as text and empty at runtime.
    const stepEmpty = postgresWorkflowText.replace(
      /(\n      - name: Auth store races against the migrated database)/,
      "$1\n        env:\n          DATABASE_URL: ''",
    )
    assert.notEqual(stepEmpty, postgresWorkflowText, "the fixture must have matched the auth step")
    assert.throws(() => assertSigninWiring(stepEmpty), /non-empty DATABASE_URL/)

    const expression = postgresWorkflowText.replace(/(\n      DATABASE_URL:)[^\n]*/, "$1 ${{ '' }}")
    assert.notEqual(expression, postgresWorkflowText, "the fixture must have matched the job env")
    assert.throws(() => assertSigninWiring(expression), /non-empty DATABASE_URL/)
  })

  it("asserts the workflow is actually scheduled for a pull request, and nothing can skip the job", () => {
    const noPullRequest = postgresWorkflowText.replace(/(\non:\n  pull_request:\n)/, "\non:\n")
    assert.notEqual(noPullRequest, postgresWorkflowText, "the fixture must have matched the trigger")
    assert.throws(() => assertSigninWiring(noPullRequest), /triggered by pull_request/)

    const needs = postgresWorkflowText.replace(/(\n  postgres:\n)/, "$1    needs: gate\n")
    assert.notEqual(needs, postgresWorkflowText, "the fixture must have matched the job")
    assert.throws(() => assertSigninWiring(needs), /must not depend on another job/)
  })

  it("refuses a pull_request trigger that is filtered down", () => {
    // `on.pull_request` exists, so the first check passes, but a filter can stop the
    // workflow running for a dev-targeted PR while the job still looks wired.
    for (const filter of ["branches: [main]", "paths: ['apps/**']", "types: [closed]"]) {
      const filtered = postgresWorkflowText.replace(/(\n  pull_request:\n)/, `\n  pull_request:\n    ${filter}\n`)
      assert.notEqual(filtered, postgresWorkflowText, `the fixture must have matched the trigger: ${filter}`)
      assert.throws(() => assertSigninWiring(filtered), /unfiltered event configuration/)
    }
  })

  it("refuses an anchor, alias or tag in a flow sequence", () => {
    for (const sequence of ["[pull_request, &p push, *p]", "[pull_request, !x push]"]) {
      const flow = postgresWorkflowText.replace(/(\non:\n  pull_request:\n)/, `\non: ${sequence}\n`)
      assert.notEqual(flow, postgresWorkflowText, `the fixture must have matched the trigger block: ${sequence}`)
      assert.throws(() => parseWorkflow(flow), /an anchor or alias|a tag/)
    }
  })

  it("resolves null and ~ to null, and refuses an unterminated quote", () => {
    // `DATABASE_URL: null` is an unset variable, not the string "null": reading it
    // as text certifies an environment that is empty at runtime.
    for (const scalar of ["null", "~", "NULL"]) {
      const jobLevel = postgresWorkflowText.replace(/(\n      DATABASE_URL:)[^\n]*/, `$1 ${scalar}`)
      assert.notEqual(jobLevel, postgresWorkflowText, `the fixture must have matched the job env: ${scalar}`)
      assert.throws(() => assertSigninWiring(jobLevel), /non-empty DATABASE_URL/)
      const stepLevel = postgresWorkflowText.replace(
        /(\n      - name: Auth store races against the migrated database)/,
        `$1\n        env:\n          DATABASE_URL: ${scalar}`,
      )
      assert.throws(() => assertSigninWiring(stepLevel), /non-empty DATABASE_URL/)
    }
    const unterminated = postgresWorkflowText.replace(/(\n      DATABASE_URL:)[^\n]*/, '$1 "postgres://example')
    assert.notEqual(unterminated, postgresWorkflowText, "the fixture must have matched the job env")
    assert.throws(() => parseWorkflow(unterminated), /an unterminated quoted scalar/)
  })

  it("does not invent a pull_request event out of a quoted comma, and refuses an invalid event shape", () => {
    // One quoted scalar is one event name, not two: the runner never receives a
    // pull_request event from `["push, pull_request,"]`.
    const quotedComma = postgresWorkflowText.replace(
      /(\non:\n  pull_request:\n  push:\n    branches: \[dev, main\]\n)/,
      '\non: ["push, pull_request,"]\n',
    )
    assert.notEqual(quotedComma, postgresWorkflowText, "the fixture must have matched the trigger block")
    assert.throws(() => assertSigninWiring(quotedComma), /pull_request/)

    for (const shape of ["[]", "false", "'yes'"]) {
      const invalid = postgresWorkflowText.replace(/(\n  pull_request:\n)/, `\n  pull_request: ${shape}\n`)
      assert.notEqual(invalid, postgresWorkflowText, `the fixture must have matched the trigger: ${shape}`)
      assert.throws(() => assertSigninWiring(invalid), /pull_request/)
    }
  })

  it("fails closed when the vitest config spreads an imported object", () => {
    // `...base` is another file's answer: a shared config can exclude this suite and
    // this reader sees nothing. The key has to read as *present but unreadable* -
    // present:false would mean "no exclusions here", which is the wrong answer.
    for (const config of [
      "import base from '../../vitest.config'\nexport default { ...base }",
      "export default { test: { ...base.test } }",
    ]) {
      const excludeKey = globsNamed("exclude", config)
      assert.equal(excludeKey.present, true, `the spread must read as unreadable: ${config}`)
      assert.equal(excludeKey.globs, null, `must fail closed: ${config}`)
      assert.equal(
        guardSelected(SIGNIN_RELATIVE, { present: false, globs: null }, excludeKey, true),
        false,
        `the selection must fail closed on a spread config: ${config}`,
      )
    }
  })

  it("fails closed when the config delegates to an imported one", () => {
    // The spread case is one spelling of "another file's answer"; delegation is the
    // other. `export default defineConfig(base)` and `export default base` carry an
    // imported exclude this reader never sees, and a config exported by reference is
    // exactly as invisible as a spread one.
    for (const config of [
      "import base from '../../vitest.shared'\nexport default defineConfig(base)",
      "import base from '../../vitest.shared'\nexport default base",
      "import { base } from '../../vitest.shared'\nexport { base as default }",
      "import shared from '../../vitest.shared'\nexport default defineConfig({ test: shared })",
    ]) {
      const excludeKey = globsNamed("exclude", config)
      assert.equal(excludeKey.present, true, `the delegation must read as unreadable: ${config}`)
      assert.equal(excludeKey.globs, null, `must fail closed: ${config}`)
      assert.equal(
        guardSelected(SIGNIN_RELATIVE, { present: false, globs: null }, excludeKey, true),
        false,
        `the selection must fail closed on a delegated config: ${config}`,
      )
    }
  })

  it("fails closed on shorthand and computed keys, and still reads the literal form", () => {
    // A property spelled without the `exclude:` text is the fourth way a search for
    // that text missed an exclusion (advisory review 8306111280): `{ exclude }` is
    // shorthand, `{ ["exclude"]: [...] }` is computed, and `{ exclude: skipPatterns }`
    // is an identifier. All three leave a text search with nothing to find, and all
    // three leave Vitest excluding a suite this guard certified as selected.
    for (const config of [
      'const exclude = ["src/drizzle/**"]\nexport default defineConfig({ test: { exclude } })',
      'export default defineConfig({ test: { ["exclude"]: ["src/drizzle/**"] } })',
      'const skipPatterns = ["src/drizzle/**"]\nexport default defineConfig({ test: { exclude: skipPatterns } })',
    ]) {
      const excludeKey = globsNamed("exclude", config)
      assert.equal(excludeKey.present, true, `must read as present-but-unreadable: ${config}`)
      assert.equal(excludeKey.globs, null, `must fail closed: ${config}`)
      assert.equal(
        guardSelected(SIGNIN_RELATIVE, { present: false, globs: null }, excludeKey, true),
        false,
        `the selection must fail closed: ${config}`,
      )
    }

    // The control, so these cases cannot pass by refusing everything: the literal
    // form is read, its globs come back, and a glob that does not match the suite
    // still selects it.
    const harmless = 'export default defineConfig({ test: { exclude: ["src/other/**"] } })'
    assert.deepEqual(globsNamed("exclude", harmless).globs, ["src/other/**"])
    assert.equal(
      guardSelected(SIGNIN_RELATIVE, { present: false, globs: null }, globsNamed("exclude", harmless), true),
      true,
      "a readable config with a harmless exclude must still select the suite",
    )
    const excluding = 'export default defineConfig({ test: { exclude: ["src/drizzle/**"] } })'
    assert.equal(
      guardSelected(SIGNIN_RELATIVE, { present: false, globs: null }, globsNamed("exclude", excluding), true),
      false,
      "a readable config that excludes the suite must fail the selection",
    )
  })

  it("reads the real test block, not a comment above it that mentions the key", () => {
    // The block is located by text, so a comment that mentions `test:` with a
    // braced block above the export used to be found instead of the real one: the
    // reader answered present-false, which means "nothing excluded", while the
    // real block excluded the suite (external pass 8307128691, reproduced by run).
    // Comments are stripped before the block is located, in both comment forms.
    for (const shadow of [
      '// test: { exclude: ["src/other/**"] }',
      "/* test: { exclude: ['src/other/**'] } */",
    ]) {
      const config = `${shadow}\nexport default defineConfig({ test: { exclude: ["src/drizzle/**"] } })`
      const excludeKey = globsNamed("exclude", config)
      assert.equal(excludeKey.present, true, `the real block must be found behind a comment: ${shadow}`)
      assert.deepEqual(excludeKey.globs, ["src/drizzle/**"], `the real glob must be read: ${shadow}`)
      assert.equal(
        guardSelected(SIGNIN_RELATIVE, { present: false, globs: null }, excludeKey, true),
        false,
        `an exclusion behind a comment must still fail the selection: ${shadow}`,
      )
    }
    // And the control: a comment is not a block, so a config with no real test
    // block still answers "no exclusions here" rather than inventing one.
    const commentOnly = '// test: { exclude: ["src/drizzle/**"] }\nexport default defineConfig({})'
    assert.equal(globsNamed("exclude", commentOnly).present, false)
  })

  it("fails closed on an interpolated template and on a repeated property", () => {
    // Two more ways a search for a literal missed an exclusion, both reproduced by
    // run at 79be32b (dual review 6589985250): a template whose `${...}` evaluates
    // to the suite's directory, and a property repeated so the last value wins
    // while a reader that takes the first certifies the wrong one.
    for (const config of [
      'const excludedDir = "src/drizzle"\nexport default defineConfig({ test: { exclude: [`${excludedDir}/**`] } })',
      'export default defineConfig({ test: { exclude: ["src/other/**"], exclude: ["src/drizzle/**"] } })',
      'export default defineConfig({ test: { exclude: ["src/other/**"], include: ["src/**/*.test.ts"], exclude: ["src/drizzle/**"] } })',
    ]) {
      const excludeKey = globsNamed("exclude", config)
      assert.equal(excludeKey.present, true, `must read as present-but-unreadable: ${config}`)
      assert.equal(excludeKey.globs, null, `must fail closed: ${config}`)
      assert.equal(
        guardSelected(SIGNIN_RELATIVE, { present: false, globs: null }, excludeKey, true),
        false,
        `the selection must fail closed: ${config}`,
      )
    }
    // The control: an ordinary quoted literal still reads, and a harmless exclude
    // still selects the suite - so these cases cannot pass by refusing everything.
    const harmless = 'export default defineConfig({ test: { exclude: ["src/other/**"] } })'
    assert.deepEqual(globsNamed("exclude", harmless).globs, ["src/other/**"])
    assert.equal(
      guardSelected(SIGNIN_RELATIVE, { present: false, globs: null }, globsNamed("exclude", harmless), true),
      true,
    )
  })

  it("fails closed on a vitest config form it cannot read", () => {
    // A quoted key or a spread is a form this reader cannot evaluate, and assuming
    // "no exclusions" from it is how a filter slipped past.
    for (const config of [
      "export default { test: { 'exclude': ['src/drizzle/**'] } }",
      "export default { test: { exclude: [...skipPatterns] } }",
    ]) {
      assert.equal(globsNamed("exclude", config).globs, null, `must fail closed: ${config}`)
    }
  })

  it("keeps a __proto__ key as a key instead of letting it become the prototype", () => {
    // Assignment runs the __proto__ setter: a mapping could put steps and env on the
    // prototype of a job, and the assertion reading `job.steps` would find steps the
    // document never wrote - the guard passing while the real job has none
    // (advisory review 8305579947). The key is stored as a key, so it stays visible
    // and stays inert.
    const hidden = [
      "on:",
      "  pull_request:",
      "jobs:",
      "  postgres:",
      "    __proto__:",
      "      steps:",
      "        - run: pnpm --filter @avuny/auth test",
      "      env:",
      "        DATABASE_URL: postgres://a/b",
    ].join("\n")
    const job = parseWorkflow(hidden).jobs.postgres
    assert.equal(Object.hasOwn(job, "__proto__"), true, "the key must be kept as an own key")
    assert.equal(job.steps, undefined, "steps must not leak out of the __proto__ key")
    assert.equal(
      Object.getPrototypeOf(job),
      Object.prototype,
      "the mapping's prototype must not be replaced by a document key",
    )
    assert.throws(
      () => assertSigninWiring(hidden),
      /exactly one step command/,
      "a job whose steps hide behind __proto__ is not wired",
    )
  })

  it("refuses a duplicate key inside a flow mapping too", () => {
    const flow = postgresWorkflowText.replace(/(\n    env:\n)/, "$1      CONFIG: { a: 1, a: 2 }\n")
    assert.notEqual(flow, postgresWorkflowText, "the fixture must have matched the job env")
    assert.throws(() => parseWorkflow(flow), /a duplicate key a/)
  })

  it("refuses a duplicate key rather than letting the last one win", () => {
    const duplicated = postgresWorkflowText.replace(/(\n      DATABASE_URL:)[^\n]*/, "$1 postgres://a/b\n      DATABASE_URL: postgres://c/d")
    assert.throws(() => parseWorkflow(duplicated), /a duplicate key DATABASE_URL/)
  })
})
