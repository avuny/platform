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

// YAML double-quoted keys decode escapes (gate 8285967139 F2:
// "\u0069f" is the operative `if` key), and single-quoted keys
// double their quote. Canonicalise every line-start key to its
// decoded plain form before any raw-text check, at job, step and
// `run:` level alike; an undecodable escape is invalid YAML and
// fails closed as an unproven key. No YAML dependency is declared
// at the root, so decoding is done here rather than imported.
const decodeYamlKey = (quoted) => {
  if (quoted.startsWith("'")) return quoted.slice(1, -1).replace(/''/g, "'")
  const body = quoted.slice(1, -1)
  let out = ""
  for (let i = 0; i < body.length; i += 1) {
    if (body[i] !== "\\") { out += body[i]; continue }
    const esc = body[i + 1]
    const hex = { x: 2, u: 4, U: 8 }[esc]
    if (hex) {
      const digits = body.slice(i + 2, i + 2 + hex)
      if (!new RegExp(`^[0-9a-fA-F]{${hex}}$`).test(digits)) return null
      out += String.fromCodePoint(Number.parseInt(digits, 16))
      i += 1 + hex
    } else {
      const simple = { 0: "\0", a: "\x07", b: "\b", t: "\t", "\t": "\t",
        n: "\n", v: "\x0b", f: "\f", r: "\r", e: "\x1b", " ": " ",
        '"': '"', "/": "/", "\\": "\\", N: "\x85", _: "\xa0" }[esc]
      if (simple === undefined) return null
      out += simple
      i += 1
    }
  }
  return out
}
const normalizeKeys = (text) =>
  text.split("\n").map((line) => {
    const m = line.match(
      /^(\s*(?:-\s+)?)(?:\?\s+)?("(?:\\.|[^"\\])*"|'(?:[^']|'')*')(\s*:.*)$/,
    )
    if (!m) return line
    const decoded = decodeYamlKey(m[2])
    return `${m[1]}${decoded ?? "__undecodable_key__"}${m[3]}`
  }).join("\n")

const verifyJob = (text = workflow) => {
  text = normalizeKeys(text)
  const start = text.indexOf("  verify:")
  assert.ok(start !== -1, "the workflow has no verify job")
  // Postgres is its own workflow file in this repo, so the slice usually runs
  // to the end of ci.yml; if a postgres job is ever added here, stop there.
  const next = text.indexOf("  postgres")
  return text.slice(start, next > start ? next : undefined)
}

// Active `run:` values in the verify job. Comment lines are not steps:
// a commented-out guard step must not satisfy the wiring assertion
// (gate 035 on #380, finding 3 — a raw substring match passed on the
// comment text alone).
const activeRuns = (text = workflow) =>
  verifyJob(text)
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("#"))
    .map((line) => line.match(/^\s*(?:-\s*)?run:\s*(.+?)\s*$/)?.[1])
    .filter(Boolean)


// The step block carrying a `run:` command: from its `- ` line to
// the next step at the same indent. A step can be present yet
// disabled (`if: false`), which activeRuns alone cannot see
// (gate 8268836634 finding 3).
const stepBlock = (runCommand, text = workflow) => {
  const lines = verifyJob(text).split("\n")
  const runAt = lines.findIndex(
    (line) => line.match(/^\s*(?:-\s*)?run:\s*(.+?)\s*$/)?.[1] === runCommand,
  )
  assert.ok(runAt !== -1, `no step runs ${runCommand}`)
  let start = runAt
  while (start > 0 && !/^\s*-\s/.test(lines[start])) start -= 1
  const indent = lines[start].match(/^\s*/)[0].length
  let end = runAt + 1
  while (
    end < lines.length &&
    !(new RegExp(`^ {${indent}}-\\s`).test(lines[end]))
  ) end += 1
  return lines.slice(start, end).join("\n")
}

// A guard step carrying any `if:` condition that is not proven
// constantly true reads as disabled: enumerating constant-false
// spellings (`false`, `!true`, `2 > 3`, ...) always lags the
// expression grammar, so the check fails closed instead
// (gate 8272373043 finding 4). A step that legitimately gains a
// condition must update this proof in the same change.
const PROVEN_TRUE_IF =
  /^\s*if:\s*(?:true|'true'|"true"|\$\{\{\s*(?:true|!\s*false|!!\s*true)\s*\}\})\s*(?:#.*)?$/

const stepDisabled = (runCommand, text = workflow) =>
  stepBlock(runCommand, text)
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("#"))
    .some((line) => /^\s*if:/.test(line) && !PROVEN_TRUE_IF.test(line))

// A guard step carrying any `continue-on-error:` that is not proven
// constantly false fails softly: the literal-`true` regex this
// replaces missed the expression form `continue-on-error:
// ${{ true }}`, which GitHub Actions honours the same way
// (gate 8283591890 F2). Fail closed on every other spelling,
// exactly as stepDisabled does for `if:`.
const PROVEN_FALSE_CONTINUE_ON_ERROR =
  /^\s*continue-on-error:\s*(?:false|'false'|"false"|\$\{\{\s*(?:false|!\s*true|!!\s*false)\s*\}\})\s*(?:#.*)?$/

const stepFailsSoftly = (runCommand, text = workflow) =>
  stepBlock(runCommand, text)
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("#"))
    .some(
      (line) =>
        /^\s*continue-on-error:/.test(line) &&
        !PROVEN_FALSE_CONTINUE_ON_ERROR.test(line),
    )

// The enclosing job can disable every step at once: a job-level
// `if:` not proven constantly true skips the whole verify job (a
// skipped required job reports success), and a job-level
// `continue-on-error:` not proven constantly false fails it soft.
// Step-level checks cannot see either (gate 8284127546 F2). Job
// properties sit at four-space indent in this workflow's proven
// shape (verifyJob anchors on `  verify:`); quoted keys fail closed
// because the proven-spelling patterns do not match them.
const jobPropertyLines = (text = workflow) =>
  verifyJob(text)
    .split("\n")
    .filter((line) => /^ {4}\S/.test(line) && !line.trimStart().startsWith("#"))

const jobDisabled = (text = workflow) =>
  jobPropertyLines(text).some(
    (line) => /^ {4}["']?if["']?\s*:/.test(line) && !PROVEN_TRUE_IF.test(line),
  )

const jobFailsSoftly = (text = workflow) =>
  jobPropertyLines(text).some(
    (line) =>
      /^ {4}["']?continue-on-error["']?\s*:/.test(line) &&
      !PROVEN_FALSE_CONTINUE_ON_ERROR.test(line),
  )

describe("the route-convention guard is wired into CI", () => {
  it("the verify job runs the guard command", () => {
    assert.ok(
      activeRuns().includes("pnpm check-route-conventions"),
      "the verify job must run pnpm check-route-conventions",
    )
  })

  it("the guard step cannot fail softly", () => {
    assert.ok(
      !stepFailsSoftly("pnpm check-route-conventions"),
      "the guard step must not be allowed to fail softly",
    )
    assert.ok(!stepFailsSoftly("pnpm check-placeholders"))
    assert.ok(!stepFailsSoftly("node --test tests/ci-wiring.test.mjs"))
    // Mutation: every fail-soft spelling on the placeholder guard
    // step must read as failing softly, literal and expression
    // forms alike (gate 8283591890 F2).
    for (const value of [
      "true",
      "${{ true }}",
      "'true'",
      "${{ !false }}",
      "${{ github.ref == 'refs/heads/main' }}",
    ]) {
      const variant = workflow.replace(
        "run: pnpm check-placeholders",
        `continue-on-error: ${value}\n        run: pnpm check-placeholders`,
      )
      assert.notEqual(variant, workflow, "mutation must change the workflow")
      assert.ok(
        stepFailsSoftly("pnpm check-placeholders", variant),
        `continue-on-error: ${value} must read as failing softly`,
      )
    }
    // An explicit false is the one proven-safe spelling.
    const explicitFalse = workflow.replace(
      "run: pnpm check-placeholders",
      "continue-on-error: false\n        run: pnpm check-placeholders",
    )
    assert.ok(!stepFailsSoftly("pnpm check-placeholders", explicitFalse))
  })

  it("this file is run by its own step, not by the step it asserts", () => {
    assert.ok(
      activeRuns().includes("node --test tests/ci-wiring.test.mjs"),
      "the wiring test needs its own CI step so removing the guard step cannot silence it",
    )
  })
})

describe("the placeholder guard is wired into CI", () => {
  it("the verify job runs the guard", () => {
    assert.ok(
      activeRuns().includes("pnpm check-placeholders"),
      "the verify job must run the placeholder guard and its tests",
    )
  })

  it("a commented-out guard step does not satisfy the wiring assertion", () => {
    const mutated = workflow.replace(
      "run: pnpm check-placeholders",
      "# run: pnpm check-placeholders",
    )
    assert.notEqual(mutated, workflow, "mutation must change the workflow text")
    assert.ok(
      !activeRuns(mutated).includes("pnpm check-placeholders"),
      "commented-out step must read as not wired",
    )
    assert.ok(activeRuns().includes("pnpm check-placeholders"))
  })

  // Owner decision 5E (khni, #420 comment 8253385924) approved the
  // reviewed workflow change switching the step to
  // `run: pnpm check-placeholders`, so the guard's own tests
  // (scripts/check-placeholders.test.mjs) execute in CI via the root
  // script asserted below; deleting the step cannot silence them
  // without failing this file's own step.
  it("the root script runs the guard and its tests together", () => {
    const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"))
    assert.equal(
      pkg.scripts["check-placeholders"],
      "node scripts/check-placeholders.mjs && node --test scripts/check-placeholders.test.mjs",
    )
  })

  it("the guard step is not disabled by an always-false condition", () => {
    assert.ok(
      !stepDisabled("pnpm check-placeholders"),
      "placeholder guard step must not carry if: false",
    )
    assert.ok(!stepDisabled("pnpm check-route-conventions"))
    assert.ok(!stepDisabled("node --test tests/ci-wiring.test.mjs"))
    // Mutation: disabling the step while leaving run: intact must
    // read as disabled, not wired.
    const mutated = workflow.replace(
      "run: pnpm check-placeholders",
      "if: false\n        run: pnpm check-placeholders",
    )
    assert.notEqual(mutated, workflow, "mutation must change the workflow text")
    assert.ok(stepDisabled("pnpm check-placeholders", mutated))
    assert.ok(
      activeRuns(mutated).includes("pnpm check-placeholders"),
      "mutation keeps the run line, proving activeRuns alone is blind to it",
    )
    // Equivalent constant-false spellings disable the step too:
    // inline-commented, expression-wrapped, quoted.
    for (const condition of [
      "if: false # disabled for now",
      "if: ${{ false }}",
      "if: ${{ !true }}",
      "if: 'false'",
      // Constant-false comparisons and unproven conditions alike:
      // fail closed on anything not proven constantly true.
      "if: ${{ 2 > 3 }}",
      "if: ${{ 1 == 2 }}",
      "if: ${{ github.ref == 'refs/heads/main' }}",
      "if: ${{ !cancelled() }}",
    ]) {
      const variant = workflow.replace(
        "run: pnpm check-placeholders",
        `${condition}\n        run: pnpm check-placeholders`,
      )
      assert.ok(
        stepDisabled("pnpm check-placeholders", variant),
        `${condition} must read as disabled`,
      )
    }
  })

  // Gate 8284127546 F2: the enclosing verify job itself must not
  // be disabled or fail soft — step checks are blind to job-level
  // `if:` / `continue-on-error:`, and a skipped required job
  // reports success.
  it("the verify job is not disabled or failing soft at job level", () => {
    assert.ok(!jobDisabled(), "verify job must not carry an unproven job-level if:")
    assert.ok(
      !jobFailsSoftly(),
      "verify job must not carry an unproven job-level continue-on-error:",
    )
    for (const condition of [
      "if: false",
      "if: ${{ false }}",
      "if: 'false'",
      "if: ${{ github.ref == 'refs/heads/main' }}",
      '"if": false',
    ]) {
      const variant = workflow.replace(
        "  verify:\n",
        `  verify:\n    ${condition}\n`,
      )
      assert.notEqual(variant, workflow, "mutation must change the workflow")
      assert.ok(jobDisabled(variant), `job-level ${condition} must read as disabled`)
      assert.ok(
        activeRuns(variant).includes("pnpm check-placeholders"),
        "mutation keeps the run line, proving step checks alone are blind to it",
      )
    }
    for (const value of ["true", "${{ true }}", "'true'", "${{ !false }}"]) {
      const variant = workflow.replace(
        "  verify:\n",
        `  verify:\n    continue-on-error: ${value}\n`,
      )
      assert.notEqual(variant, workflow, "mutation must change the workflow")
      assert.ok(
        jobFailsSoftly(variant),
        `job-level continue-on-error: ${value} must read as failing softly`,
      )
    }
    // Job properties after the steps block are still job-level.
    const trailing = `${workflow}\n    if: false\n`
    assert.ok(jobDisabled(trailing), "trailing job-level if: false must read as disabled")
    // Gate 8285967139 F2: YAML double-quoted keys decode escapes,
    // so an escaped spelling is the operative key. Job-level and
    // step-level alike must read as disabled / failing softly.
    for (const condition of [
      '"\\u0069f": false',
      '"\\x69f": false',
      '"continue-on-\\u0065rror": true',
    ]) {
      const variant = workflow.replace(
        "  verify:\n",
        `  verify:\n    ${condition}\n`,
      )
      assert.notEqual(variant, workflow, "mutation must change the workflow")
      assert.ok(
        jobDisabled(variant) || jobFailsSoftly(variant),
        `job-level ${condition} must be detected after YAML decoding`,
      )
    }
    for (const condition of [
      '"\\u0069f": false',
      '"continue-on-\\u0065rror": true',
    ]) {
      const variant = workflow.replace(
        "run: pnpm check-placeholders",
        `${condition}\n        run: pnpm check-placeholders`,
      )
      assert.ok(
        stepDisabled("pnpm check-placeholders", variant) ||
          stepFailsSoftly("pnpm check-placeholders", variant),
        `step-level ${condition} must be detected after YAML decoding`,
      )
    }
    // Proven-constant spellings stay allowed.
    const proven = workflow.replace(
      "  verify:\n",
      "  verify:\n    if: true\n    continue-on-error: false\n",
    )
    assert.ok(!jobDisabled(proven))
    assert.ok(!jobFailsSoftly(proven))
  })
})
