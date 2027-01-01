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
// Explicit mapping keys put the key and its value indicator on
// separate lines (gate 8288088734 F1):
//     ? "if"
//     : false
// A line-oriented check reads neither line as an `if:` property, so
// the job/step is disabled while the wiring test stays green. Join
// every explicit key with its `:` line (blank/comment lines may sit
// between them) into the plain `key: value` form before any check,
// at job, step and `run:` level alike. An explicit key whose value
// indicator never arrives, or whose key is a block scalar / flow
// node this join cannot prove, is left in place and fails closed
// as an unproven key construct below.
const joinExplicitKeys = (text) => {
  const lines = text.split("\n")
  const out = []
  for (let i = 0; i < lines.length; i += 1) {
    const m = lines[i].match(
      /^(\s*(?:-\s+)?)\?\s+("(?:\\.|[^"\\])*"|'(?:[^']|'')*'|[^\s:#][^:#]*?)\s*(?:#.*)?$/,
    )
    if (!m) { out.push(lines[i]); continue }
    let j = i + 1
    while (j < lines.length && /^\s*(?:#.*)?$/.test(lines[j])) j += 1
    const value = lines[j]?.match(/^\s*:(?:\s+(.*\S))?\s*(?:#.*)?$/)
    if (!value) { out.push(lines[i]); continue }
    const key = /^["']/.test(m[2])
      ? decodeYamlKey(m[2]) ?? "__undecodable_key__"
      : m[2].trim()
    out.push(`${m[1]}${key}:${value[1] ? ` ${value[1]}` : ""}`)
    i = j
  }
  return out.join("\n")
}

const normalizeKeys = (text) =>
  joinExplicitKeys(text).split("\n").map((line) => {
    const m = line.match(
      /^(\s*(?:-\s+)?)(?:\?\s+)?("(?:\\.|[^"\\])*"|'(?:[^']|'')*')(\s*:.*)$/,
    )
    if (m) {
      const decoded = decodeYamlKey(m[2])
      return `${m[1]}${decoded ?? "__undecodable_key__"}${m[3]}`
    }
    // Plain explicit key on one line (`? if: false`): strip the
    // indicator so the property reads in its plain form.
    const plain = line.match(/^(\s*(?:-\s+)?)\?\s+([^\s:#][^:#]*?\s*:.*)$/)
    return plain ? `${plain[1]}${plain[2]}` : line
  }).join("\n")

// Key constructs the line checks cannot prove, in a scope where a
// key can disable or soften the guard: a merge key (`<<:`, quoted
// form already normalised) importing `if:`/`continue-on-error:`
// from an anchor defined anywhere in the file, an anchored or
// tagged key, an alias standing in for the whole mapping, a
// leftover explicit key/value indicator the join could not prove
// (block-scalar or flow key), or a quoted key the normaliser did
// not canonicalise (multiline quoted key). Any of these in the
// guard step or the job properties reads as unproven and fails
// closed, exactly as an unproven `if:` condition does.
const UNPROVEN_KEY_CONSTRUCT =
  /^\s*(?:-\s+)?(?:<<\s*:|["']|\?(?:\s|$)|:(?:\s|$)|[&*!]\S)/

const verifyJob = (text = workflow) => {
  text = normalizeKeys(text)
  const start = text.indexOf("  verify:")
  assert.ok(start !== -1, "the workflow has no verify job")
  // Postgres is its own workflow file in this repo, so the slice usually runs
  // to the end of ci.yml; if a postgres job is ever added here, stop there.
  const next = text.indexOf("  postgres")
  return text.slice(start, next > start ? next : undefined)
}

// Direct properties of each item in the verify job's `steps:`
// sequence. Only a `run:` that is a direct property of a step item
// executes: a nested `env.run` / `with.run` string on a `uses:`
// step is inert data, yet a line search over the whole job reads
// it as the guard command while nothing runs (gate 8289474448 F1,
// concurred by dual 005). The same nesting applies in reverse to
// `if:` / `continue-on-error:`: nested under `env:` they are
// variable names, not step controls. So parse the sequence shape:
// step items sit at one indent under the job-level `steps:` key,
// their direct properties at the key column of the item's first
// line, and anything deeper is nested data. Flow-mapping steps
// (`- {run: ...}`), a step carrying both `uses:` and `run:`, and
// duplicate direct `run:` keys are shapes this proof cannot
// establish, so they fail closed as not wired.
const stepItems = (text = workflow) => {
  const lines = verifyJob(text).split("\n")
  const stepsAt = lines.findIndex((line) => /^\s+steps:\s*(?:#.*)?$/.test(line))
  if (stepsAt === -1) return []
  const stepsIndent = lines[stepsAt].match(/^\s*/)[0].length
  const items = []
  let itemIndent = null
  for (let i = stepsAt + 1; i < lines.length; i += 1) {
    const line = lines[i]
    if (!line.trim() || line.trimStart().startsWith("#")) {
      items.at(-1)?.lines.push(line)
      continue
    }
    const indent = line.match(/^\s*/)[0].length
    if (indent <= stepsIndent) break
    const item = line.match(/^(\s*)-\s+(\S.*)?$/)
    if (item && (itemIndent === null || indent === itemIndent)) {
      itemIndent = indent
      const keyColumn = line.length - (item[2]?.length ?? 0)
      items.push({ keyColumn, lines: [item[2] ?? ""] })
      continue
    }
    items.at(-1)?.lines.push(line)
  }
  return items.map(({ keyColumn, lines: itemLines }) => {
    const direct = itemLines.filter(
      (line, index) =>
        index === 0 ||
        (line.match(/^\s*/)[0].length === keyColumn &&
          !line.trimStart().startsWith("#")),
    )
    const runs = direct
      .map((line) => line.trim().match(/^run:\s*(.+?)\s*$/)?.[1])
      .filter(Boolean)
    const hasUses = direct.some((line) => /^uses\s*:/.test(line.trim()))
    return {
      direct,
      run: runs.length === 1 && !hasUses ? runs[0] : null,
    }
  })
}

// Active `run:` values in the verify job: direct step properties
// only (see stepItems). Comment lines are not steps: a
// commented-out guard step must not satisfy the wiring assertion
// (gate 035 on #380, finding 3).
const activeRuns = (text = workflow) =>
  stepItems(text).map((item) => item.run).filter(Boolean)

// The direct property lines of the step carrying a `run:` command.
// A step can be present yet disabled (`if: false`), which
// activeRuns alone cannot see (gate 8268836634 finding 3); nested
// `env.if` data must not read as that control either.
const stepBlock = (runCommand, text = workflow) => {
  const item = stepItems(text).find((step) => step.run === runCommand)
  assert.ok(item, `no step runs ${runCommand}`)
  return item.direct.join("\n")
}

// A guard step carrying any `if:` condition that is not proven
// constantly true reads as disabled: enumerating constant-false
// spellings (`false`, `!true`, `2 > 3`, ...) always lags the
// expression grammar, so the check fails closed instead
// (gate 8272373043 finding 4). A step that legitimately gains a
// condition must update this proof in the same change.
const PROVEN_TRUE_IF =
  /^\s*(?:-\s+)?if\s*:\s*(?:true|'true'|"true"|\$\{\{\s*(?:true|!\s*false|!!\s*true)\s*\}\})\s*(?:#.*)?$/

const stepDisabled = (runCommand, text = workflow) =>
  stepBlock(runCommand, text)
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("#"))
    .some(
      (line) =>
        UNPROVEN_KEY_CONSTRUCT.test(line) ||
        (/^\s*(?:-\s+)?if\s*:/.test(line) && !PROVEN_TRUE_IF.test(line)),
    )

// A guard step carrying any `continue-on-error:` that is not proven
// constantly false fails softly: the literal-`true` regex this
// replaces missed the expression form `continue-on-error:
// ${{ true }}`, which GitHub Actions honours the same way
// (gate 8283591890 F2). Fail closed on every other spelling,
// exactly as stepDisabled does for `if:`.
const PROVEN_FALSE_CONTINUE_ON_ERROR =
  /^\s*(?:-\s+)?continue-on-error\s*:\s*(?:false|'false'|"false"|\$\{\{\s*(?:false|!\s*true|!!\s*false)\s*\}\})\s*(?:#.*)?$/

const stepFailsSoftly = (runCommand, text = workflow) =>
  stepBlock(runCommand, text)
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("#"))
    .some(
      (line) =>
        UNPROVEN_KEY_CONSTRUCT.test(line) ||
        (/^\s*(?:-\s+)?continue-on-error\s*:/.test(line) &&
          !PROVEN_FALSE_CONTINUE_ON_ERROR.test(line)),
    )

// The enclosing job can disable every step at once: a job-level
// `if:` not proven constantly true skips the whole verify job (a
// skipped required job reports success), and a job-level
// `continue-on-error:` not proven constantly false fails it soft.
// Step-level checks cannot see either (gate 8284127546 F2). Job
// property indent is derived from the first property line rather
// than assumed four spaces, so reindenting the whole job cannot
// move its properties out of the check; quoted keys are normalised
// before this runs and anything still unproven fails closed.
const jobPropertyLines = (text = workflow) => {
  const lines = verifyJob(text).split("\n")
  const first = lines.slice(1).find((line) => /^\s+\S/.test(line) &&
    !line.trimStart().startsWith("#"))
  const indent = first?.match(/^\s*/)[0].length ?? 4
  return lines.filter(
    (line) =>
      new RegExp(`^ {${indent}}\\S`).test(line) &&
      !line.trimStart().startsWith("#"),
  )
}

// Anything on the `verify:` line itself after the colon (a flow
// mapping carrying `if:`, an alias standing in for the job, an
// anchor) is a job shape the line checks cannot prove.
const verifyLineUnproven = (text = workflow) => {
  const first = verifyJob(text).split("\n")[0]
  return !/^\s*verify:\s*(?:#.*)?$/.test(first)
}

const jobDisabled = (text = workflow) =>
  verifyLineUnproven(text) ||
  jobPropertyLines(text).some(
    (line) =>
      UNPROVEN_KEY_CONSTRUCT.test(line) ||
      (/^\s*if\s*:/.test(line) && !PROVEN_TRUE_IF.test(line)),
  )

const jobFailsSoftly = (text = workflow) =>
  verifyLineUnproven(text) ||
  jobPropertyLines(text).some(
    (line) =>
      UNPROVEN_KEY_CONSTRUCT.test(line) ||
      (/^\s*continue-on-error\s*:/.test(line) &&
        !PROVEN_FALSE_CONTINUE_ON_ERROR.test(line)),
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

  // Gate 8289474448 F1: only a direct `run:` property of a
  // `verify.steps` item executes. A `uses:` step carrying the
  // guard command as nested `env.run` / `with.run` data runs
  // nothing, so every nested spelling must read as not wired,
  // and nested `env.if` / `env.continue-on-error` data on the
  // real step must not read as step controls either.
  it("a nested env.run on a uses step does not satisfy the wiring assertion", () => {
    const step =
      "      - name: Placeholder-script guard (#160)\n        run: pnpm check-placeholders"
    for (const nested of [
      "      - name: Placeholder-script guard (#160)\n        uses: actions/checkout@v4\n        env:\n          run: pnpm check-placeholders",
      "      - name: Placeholder-script guard (#160)\n        uses: actions/checkout@v4\n        with:\n          run: pnpm check-placeholders",
      "      - name: Placeholder-script guard (#160)\n        uses: actions/checkout@v4\n        env:\n          ? run\n          : pnpm check-placeholders",
      "      - name: Placeholder-script guard (#160)\n        uses: actions/checkout@v4\n        env: { run: pnpm check-placeholders }",
      // Sibling unproven step shapes fail closed the same way:
      // flow-mapping step, uses+run together, duplicate run keys.
      "      - { name: Placeholder-script guard, run: pnpm check-placeholders }",
      "      - name: Placeholder-script guard (#160)\n        uses: actions/checkout@v4\n        run: pnpm check-placeholders",
      "      - name: Placeholder-script guard (#160)\n        run: pnpm check-placeholders\n        run: echo done",
    ]) {
      const mutated = workflow.replace(step, nested)
      assert.notEqual(mutated, workflow, "mutation must change the workflow text")
      assert.ok(
        !activeRuns(mutated).includes("pnpm check-placeholders"),
        `nested/unproven step must read as not wired: ${nested}`,
      )
    }
    const nestedControls = workflow.replace(
      step,
      `${step}\n        env:\n          if: false\n          continue-on-error: true`,
    )
    assert.notEqual(nestedControls, workflow)
    assert.ok(activeRuns(nestedControls).includes("pnpm check-placeholders"))
    assert.ok(!stepDisabled("pnpm check-placeholders", nestedControls))
    assert.ok(!stepFailsSoftly("pnpm check-placeholders", nestedControls))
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
    // Gate 8288088734 F1: multiline explicit mapping keys resolve
    // to the operative property in YAML, so job-level and
    // step-level explicit `if:` / `continue-on-error:` must read
    // as disabled / failing softly, quoted and plain alike, with
    // or without a comment between key and value indicator.
    for (const condition of [
      '? "if"\n    : false',
      "? if\n    : false",
      '? "if"\n    # disabled for now\n    : false',
      '? "continue-on-error"\n    : true',
      "? continue-on-error\n    : true",
    ]) {
      const variant = workflow.replace(
        "  verify:\n",
        `  verify:\n    ${condition}\n`,
      )
      assert.notEqual(variant, workflow, "mutation must change the workflow")
      assert.ok(
        jobDisabled(variant) || jobFailsSoftly(variant),
        `job-level explicit key ${JSON.stringify(condition)} must be detected`,
      )
      assert.ok(
        activeRuns(variant).includes("pnpm check-placeholders"),
        "mutation keeps the run line, proving step checks alone are blind to it",
      )
    }
    for (const condition of [
      '? "if"\n        : false',
      "? if\n        : false",
      '? "continue-on-error"\n        : true',
    ]) {
      const variant = workflow.replace(
        "run: pnpm check-placeholders",
        `${condition}\n        run: pnpm check-placeholders`,
      )
      assert.notEqual(variant, workflow, "mutation must change the workflow")
      assert.ok(
        stepDisabled("pnpm check-placeholders", variant) ||
          stepFailsSoftly("pnpm check-placeholders", variant),
        `step-level explicit key ${JSON.stringify(condition)} must be detected`,
      )
    }
    // Sibling key forms swept in the same cure: explicit key as
    // the step's first property, space before the colon, `- if:`
    // as first property, merge keys importing the property from
    // an anchor, anchored/tagged keys, and a multiline quoted
    // key the normaliser cannot canonicalise. Each must fail
    // closed at job and step level alike.
    for (const condition of [
      "if : false",
      "<<: *guard-off",
      '"<<": *guard-off',
      "&anchor if: false",
      "!!str if: false",
      '"i\\\n      f": false',
    ]) {
      const variant = workflow.replace(
        "  verify:\n",
        `  verify:\n    ${condition}\n`,
      )
      assert.notEqual(variant, workflow, "mutation must change the workflow")
      assert.ok(
        jobDisabled(variant),
        `job-level ${JSON.stringify(condition)} must fail closed`,
      )
    }
    for (const condition of [
      "if : false",
      "continue-on-error : true",
      "<<: *guard-off",
      "&anchor if: false",
      "!!str if: false",
    ]) {
      const variant = workflow.replace(
        "run: pnpm check-placeholders",
        `${condition}\n        run: pnpm check-placeholders`,
      )
      assert.ok(
        stepDisabled("pnpm check-placeholders", variant) ||
          stepFailsSoftly("pnpm check-placeholders", variant),
        `step-level ${JSON.stringify(condition)} must fail closed`,
      )
    }
    const dashIf = workflow.replace(
      "      - name: Placeholder-script guard (#160)\n        run: pnpm check-placeholders",
      "      - if: false\n        run: pnpm check-placeholders",
    )
    assert.notEqual(dashIf, workflow, "mutation must change the workflow")
    assert.ok(stepDisabled("pnpm check-placeholders", dashIf))
    const dashExplicit = workflow.replace(
      "      - name: Placeholder-script guard (#160)\n        run: pnpm check-placeholders",
      "      - ? if\n        : false\n        run: pnpm check-placeholders",
    )
    assert.notEqual(dashExplicit, workflow, "mutation must change the workflow")
    assert.ok(stepDisabled("pnpm check-placeholders", dashExplicit))
    // Reindenting the whole job cannot move job properties out
    // of the check: property indent is derived, not assumed.
    const reindented = workflow
      .split("\n")
      .map((line) => (/^ {4}\S/.test(line) || /^ {5,}/.test(line)
        ? `  ${line}`
        : line))
      .join("\n")
      .replace("  verify:\n", "  verify:\n      if: false\n")
    assert.notEqual(reindented, workflow, "mutation must change the workflow")
    assert.ok(jobDisabled(reindented), "reindented job-level if: must be detected")
    // Proven-constant spellings stay allowed, explicit-key form
    // included: the join proves the value, it does not ban the key.
    const proven = workflow.replace(
      "  verify:\n",
      "  verify:\n    if: true\n    continue-on-error: false\n",
    )
    assert.ok(!jobDisabled(proven))
    assert.ok(!jobFailsSoftly(proven))
    const provenExplicit = workflow.replace(
      "  verify:\n",
      '  verify:\n    ? "if"\n    : true\n',
    )
    assert.ok(!jobDisabled(provenExplicit))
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

const globsNamed = (key) => {
  const keyAt = authVitestConfig.indexOf(`${key}:`)
  if (keyAt === -1) return { present: false, globs: null }
  const open = authVitestConfig.indexOf("[", keyAt)
  const close = authVitestConfig.indexOf("]", open)
  if (open === -1 || close === -1) return { present: true, globs: null }
  const body = authVitestConfig.slice(open + 1, close)
  const globs = [...body.matchAll(/["'`]([^"'`]+)["'`]/g)].map((hit) => hit[1])
  return { present: true, globs }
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
