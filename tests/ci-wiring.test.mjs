// The guard's merge-blocking wiring, asserted from outside the guard.
//
// The same assertion inside route-conventions.test.mjs cannot catch its own
// removal: that file only runs because the CI step it asserts exists. This file
// is run by its own CI step, so deleting the guard step leaves this one running
// and failing - which is the mutation the review skill asks for.
// It also runs in the independent `ci-wiring` job (gate
// 8293324642 F1): a check inside the verify job cannot detect
// that job itself being skipped, so the job-level assertions
// below execute outside the job they assert on.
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


// Scalar and flow content is data, not workflow structure (gate
// 8291148915 F1): a top-level `env:` literal/folded block scalar
// containing YAML-looking text impersonated `jobs.verify` for the
// old substring search while the real job carried `if: false`.
// Blank every line that is block-scalar content, multiline quoted
// scalar continuation, or flow-collection continuation before any
// structural check, so only mapping/sequence structure remains.
// Header lines stay: they carry the key. A quote or flow that
// never closes blanks to end of file, which fails closed as a
// missing verify job. No YAML dependency is declared at the root,
// so this scanner is the structural proof, exactly as the key
// decoder above is.
const scanQuoted = (text, quote) => {
  for (let i = 0; i < text.length; i += 1) {
    if (quote === '"') {
      if (text[i] === "\\") i += 1
      else if (text[i] === '"') return i + 1
    } else if (text[i] === "'") {
      if (text[i + 1] === "'") i += 1
      else return i + 1
    }
  }
  return -1
}

const scanFlow = (text, depth, quote) => {
  let i = 0
  while (i < text.length) {
    const ch = text[i]
    if (quote) {
      const end = scanQuoted(text.slice(i), quote)
      if (end === -1) return { depth, quote }
      i += end
      quote = null
      continue
    }
    // A quote opens a scalar only at a node start; an apostrophe
    // inside a plain scalar (`don't`) is data.
    if ((ch === '"' || ch === "'") &&
        (i === 0 || /[\s[{,:]/.test(text[i - 1]))) {
      quote = ch
      i += 1
      continue
    }
    if (ch === "#" && (i === 0 || /\s/.test(text[i - 1]))) break
    if (ch === "{" || ch === "[") depth += 1
    if (ch === "}" || ch === "]") depth -= 1
    i += 1
  }
  return { depth, quote }
}

// The scalar/flow node a line opens, if any: a mapping value
// (`key: |`, `- key: "`, `: {`), a sequence item node (`- |`),
// or a standalone node line (value on its own line under a key).
// Anchors/tags before the node are skipped. `nodeIndent` is the
// indent block-scalar content must exceed: the key column for a
// mapping value, the dash indent for a sequence item.
const scalarHeader = (line) => {
  const indent = line.match(/^ */)[0].length
  const dash = line.match(/^(\s*)-\s+/)
  const rest = dash ? line.slice(dash[0].length) : line.slice(indent)
  const keyColumn = line.length - rest.length
  let value = null
  let nodeIndent = dash ? dash[1].length : indent
  const quotedKey = rest.match(
    /^("(?:\\.|[^"\\])*"|'(?:[^']|'')*')\s*:(?:\s+(.*))?$/,
  )
  const explicitValue = rest.match(/^:(?:\s+(.*))?$/)
  const plainKey = rest.match(/^[^:#\s][^:]*?:(?:\s+(.*))?$/)
  if (/^["']/.test(rest) && scanQuoted(rest.slice(1), rest[0]) === -1) {
    value = rest
  } else if (quotedKey) {
    value = quotedKey[2] ?? null
    nodeIndent = keyColumn
  } else if (explicitValue) {
    value = explicitValue[1] ?? null
    nodeIndent = indent
  } else if (plainKey) {
    value = plainKey[1] ?? null
    nodeIndent = keyColumn
  } else {
    value = rest
    if (!dash) nodeIndent = indent - 1
  }
  if (value === null) return null
  let node = value.trim()
  while (/^(?:&\S+|!\S+)\s+/.test(node)) {
    node = node.replace(/^(?:&\S+|!\S+)\s+/, "")
  }
  const block = node.match(/^[|>](?:([+-])?(\d)?|(\d)([+-])?)?\s*(?:#.*)?$/)
  if (block) {
    const digit = block[2] ?? block[3]
    return {
      kind: "block",
      minContentIndent: nodeIndent + 1,
      contentIndent: digit ? nodeIndent + Number(digit) : null,
    }
  }
  if (/^["']/.test(node)) {
    return scanQuoted(node.slice(1), node[0]) === -1
      ? { kind: "quote", quote: node[0] }
      : null
  }
  if (node.startsWith("{") || node.startsWith("[")) {
    return { kind: "flow", value: node }
  }
  return null
}

const blankScalarContent = (text) => {
  const out = []
  let block = null
  let quote = null
  let flow = null
  for (const line of text.split("\n")) {
    if (block) {
      const indent = line.match(/^ */)[0].length
      if (!line.trim()) { out.push(""); continue }
      if (block.contentIndent === null &&
          indent >= block.minContentIndent) {
        block.contentIndent = indent
      }
      if (block.contentIndent !== null &&
          indent >= block.contentIndent) {
        out.push("")
        continue
      }
      block = null
    }
    if (quote) {
      out.push("")
      if (scanQuoted(line, quote) !== -1) quote = null
      continue
    }
    if (flow) {
      out.push("")
      flow = scanFlow(line, flow.depth, flow.quote)
      if (flow.depth <= 0 && !flow.quote) flow = null
      continue
    }
    out.push(line)
    if (!line.trim() || line.trimStart().startsWith("#")) continue
    const header = scalarHeader(line)
    if (!header) continue
    if (header.kind === "block") block = header
    else if (header.kind === "quote") quote = header.quote
    else {
      const scanned = scanFlow(header.value, 0, null)
      if (scanned.depth > 0 || scanned.quote) flow = scanned
    }
  }
  return out.join("\n")
}

// A job, located structurally: the single direct child of the
// single top-level `jobs:` mapping, sliced
// to the next job or top-level key. Substring search is gone
// (gate 8291148915 F1): scalar content is blanked first, quoted
// and explicit keys are normalised, and every shape this proof
// cannot establish — flow/anchored `jobs:` or `verify:`, a merge
// key at top or jobs level importing the job from an anchor,
// duplicate `jobs:`/`verify:` keys (parsers resolve duplicates
// last-wins, so the first match proves nothing), a second
// document — fails closed instead of reading as wired.
const jobBlock = (name, text = workflow) => {
  const lines = normalizeKeys(blankScalarContent(text)).split("\n")
  const structural = (line) =>
    line.trim() !== "" && !line.trimStart().startsWith("#")
  const indentOf = (line) => line.match(/^ */)[0].length
  const topLevel = lines
    .map((line, index) => ({ line, index }))
    .filter(({ line }) => structural(line) && indentOf(line) === 0)
  const markers = topLevel.filter(({ line }) =>
    /^(?:---|\.\.\.)(?:\s|$)/.test(line))
  assert.ok(
    markers.length === 0 ||
      (markers.length === 1 && markers[0].index === topLevel[0].index &&
        markers[0].line.startsWith("---")),
    "the workflow must be a single YAML document",
  )
  for (const { line } of topLevel) {
    assert.ok(
      !UNPROVEN_KEY_CONSTRUCT.test(line),
      `unproven top-level key construct: ${line}`,
    )
  }
  const jobs = topLevel.filter(({ line }) => /^jobs\s*:/.test(line))
  assert.ok(jobs.length === 1, "the workflow must have exactly one jobs mapping")
  assert.ok(
    /^jobs:\s*(?:#.*)?$/.test(jobs[0].line),
    "jobs must be a plain block mapping this proof can read",
  )
  const jobsAt = jobs[0].index
  const jobsEnd = topLevel.find(({ index }) => index > jobsAt)?.index ??
    lines.length
  const firstChild = lines.findIndex(
    (line, index) => index > jobsAt && index < jobsEnd && structural(line),
  )
  assert.ok(firstChild !== -1, "the jobs mapping is empty")
  const childIndent = indentOf(lines[firstChild])
  assert.ok(childIndent > 0, "jobs children must be indented under jobs:")
  const children = lines
    .map((line, index) => ({ line, index }))
    .filter(({ line, index }) =>
      index > jobsAt && index < jobsEnd && structural(line) &&
      indentOf(line) === childIndent)
  for (const { line } of children) {
    assert.ok(
      !UNPROVEN_KEY_CONSTRUCT.test(line),
      `unproven jobs-level key construct: ${line}`,
    )
  }
  const verify = children.filter(({ line }) =>
    new RegExp(`^ {${childIndent}}${name}\\s*:`).test(line))
  assert.ok(
    verify.length === 1,
    `the workflow must have exactly one ${name} job`,
  )
  const verifyAt = verify[0].index
  let end = jobsEnd
  for (let i = verifyAt + 1; i < jobsEnd; i += 1) {
    if (structural(lines[i]) && indentOf(lines[i]) <= childIndent) {
      end = i
      break
    }
  }
  return lines.slice(verifyAt, end).join("\n")
}

// Direct property indent of the verify job: the shallowest
// structural indent below the `verify:` line. Nested mappings
// (env, with) and step items sit deeper, so only lines at this
// indent are job properties — including the one `steps:` key.
const jobPropertyIndent = (lines) => {
  const verifyIndent = lines[0].match(/^ */)[0].length
  const indents = lines.slice(1)
    .filter((line) => line.trim() && !line.trimStart().startsWith("#"))
    .map((line) => line.match(/^ */)[0].length)
    .filter((indent) => indent > verifyIndent)
  return indents.length ? Math.min(...indents) : null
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
const stepItems = (text = workflow, job = "verify") => {
  const lines = jobBlock(job, text).split("\n")
  // Only the direct job-level `steps:` key counts: a nested
  // `env.steps` mapping before it is data, and duplicate direct
  // `steps:` keys resolve last-wins in YAML parsers, so either
  // shape fails closed as not wired (gate 8291148915 F1 sweep).
  const propertyIndent = jobPropertyIndent(lines)
  const stepsLines = lines
    .map((line, index) => ({ line, index }))
    .filter(({ line }) =>
      propertyIndent !== null &&
      line.match(/^ */)[0].length === propertyIndent &&
      /^\s+steps:\s*(?:#.*)?$/.test(line))
  if (stepsLines.length !== 1) return []
  const stepsAt = stepsLines[0].index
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
const activeRuns = (text = workflow, job = "verify") =>
  stepItems(text, job).map((item) => item.run).filter(Boolean)

// The direct property lines of the step carrying a `run:` command.
// A step can be present yet disabled (`if: false`), which
// activeRuns alone cannot see (gate 8268836634 finding 3); nested
// `env.if` data must not read as that control either.
const stepBlock = (runCommand, text = workflow, job = "verify") => {
  const item = stepItems(text, job).find((step) => step.run === runCommand)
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

const stepDisabled = (runCommand, text = workflow, job = "verify") =>
  stepBlock(runCommand, text, job)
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

const stepFailsSoftly = (runCommand, text = workflow, job = "verify") =>
  stepBlock(runCommand, text, job)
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
const jobPropertyLines = (text = workflow, job = "verify") => {
  const lines = jobBlock(job, text).split("\n")
  const indent = jobPropertyIndent(lines) ?? 4
  return lines.filter(
    (line) =>
      new RegExp(`^ {${indent}}\\S`).test(line) &&
      !line.trimStart().startsWith("#"),
  )
}

// Anything on the `verify:` line itself after the colon (a flow
// mapping carrying `if:`, an alias standing in for the job, an
// anchor) is a job shape the line checks cannot prove.
const verifyLineUnproven = (text = workflow, job = "verify") => {
  const first = jobBlock(job, text).split("\n")[0]
  return !new RegExp(`^\\s*${job}:\\s*(?:#.*)?$`).test(first)
}

const jobDisabled = (text = workflow, job = "verify") =>
  verifyLineUnproven(text, job) ||
  jobPropertyLines(text, job).some(
    (line) =>
      UNPROVEN_KEY_CONSTRUCT.test(line) ||
      (/^\s*if\s*:/.test(line) && !PROVEN_TRUE_IF.test(line)),
  )

const jobFailsSoftly = (text = workflow, job = "verify") =>
  verifyLineUnproven(text, job) ||
  jobPropertyLines(text, job).some(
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
    const job = verifyJob()
    const steps = stepsRunning(job, "pnpm check-route-conventions")
    assert.equal(steps.length, 1, "the verify job must run pnpm check-route-conventions as exactly one step")
    assertNoCondition(job, steps[0], "guard step")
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

  // Gate 8291148915 F1: scalar content is data, not structure. A
  // top-level `env:` block scalar containing a fake `jobs.verify`
  // impersonated the real job for the old substring search while
  // the real job was disabled / the guard step missing. Literal
  // and folded scalars, multiline quoted scalars, and a scalar
  // nested inside the verify job itself must all read as the
  // real job's state, never the fake one's.
  it("a scalar cannot impersonate the verify job", () => {
    const fakeJob = (header) => [
      "env:",
      `  CI_WIRING_FIXTURE: ${header}`,
      "    jobs:",
      "      verify:",
      "        runs-on: ubuntu-latest",
      "        steps:",
      "          - run: pnpm check-placeholders",
      "          - run: pnpm check-route-conventions",
      "          - run: node --test tests/ci-wiring.test.mjs",
    ].join("\n")
    const guardRemoved = workflow.replace(
      "run: pnpm check-placeholders",
      "run: echo skipped",
    )
    assert.notEqual(guardRemoved, workflow)
    for (const header of ["|", ">", "|-", ">+", "|2"]) {
      const variant = `${fakeJob(header)}\n${guardRemoved}`
      assert.ok(
        !activeRuns(variant).includes("pnpm check-placeholders"),
        `block scalar ${header} must not impersonate the verify job`,
      )
    }
    // The gate's exact scenario: fake job in a literal scalar,
    // real verify job disabled.
    const disabled = `${fakeJob("|")}\n${workflow.replace(
      "  verify:\n",
      "  verify:\n    if: false\n",
    )}`
    assert.ok(jobDisabled(disabled), "real job-level if: false must be seen")
    // Multiline quoted scalars carrying the same fake job.
    for (const quote of ['"', "'"]) {
      const variant = [
        "env:",
        `  CI_WIRING_FIXTURE: ${quote}jobs:`,
        "      verify:",
        "        steps:",
        `          - run: pnpm check-placeholders${quote}`,
        guardRemoved,
      ].join("\n")
      assert.ok(
        !activeRuns(variant).includes("pnpm check-placeholders"),
        `multiline ${quote}-quoted scalar must not impersonate the verify job`,
      )
    }
    // A scalar nested inside the real job, before its steps.
    const nested = guardRemoved.replace(
      "  verify:\n",
      "  verify:\n    env:\n      FAKE: |\n        steps:\n" +
        "          - run: pnpm check-placeholders\n",
    )
    assert.notEqual(nested, guardRemoved)
    assert.ok(!activeRuns(nested).includes("pnpm check-placeholders"))
    // A block-scalar step script containing a fake step item.
    const scriptStep = workflow.replace(
      "      - name: Placeholder-script guard (#160)\n" +
        "        run: pnpm check-placeholders",
      "      - name: Placeholder-script guard (#160)\n" +
        "        run: |\n          echo not the guard\n" +
        "          - run: pnpm check-placeholders",
    )
    assert.notEqual(scriptStep, workflow)
    assert.ok(!activeRuns(scriptStep).includes("pnpm check-placeholders"))
  })

  // Sibling structural shapes swept with gate 8291148915 F1: the
  // job is located as the single direct `verify` child of the
  // single top-level `jobs:` mapping, so other jobs, duplicate
  // keys, merge keys, flow mappings and a nested `env.steps`
  // cannot stand in for it, while quoted and explicit
  // `jobs:`/`verify:` keys still read as wired.
  it("only the direct jobs.verify child counts as the verify job", () => {
    const guardRemoved = workflow.replace(
      "run: pnpm check-placeholders",
      "run: echo skipped",
    )
    // Another job before verify carrying the guard step.
    const otherFirst = guardRemoved.replace(
      "  verify:\n",
      "  other:\n    runs-on: ubuntu-latest\n    steps:\n" +
        "      - run: pnpm check-placeholders\n  verify:\n",
    )
    assert.notEqual(otherFirst, guardRemoved)
    assert.ok(!activeRuns(otherFirst).includes("pnpm check-placeholders"))
    // A job after verify carrying if: false does not disable verify.
    const otherAfter = `${workflow}\n  postgres:\n    if: false\n` +
      "    runs-on: ubuntu-latest\n    steps:\n      - run: echo hi\n"
    assert.ok(!jobDisabled(otherAfter))
    assert.ok(activeRuns(otherAfter).includes("pnpm check-placeholders"))
    // Duplicate keys resolve last-wins in YAML parsers: fail closed.
    assert.throws(
      () => activeRuns(`${workflow}\n  verify:\n    steps:\n` +
        "      - run: echo duplicate\n"),
      /exactly one verify job/,
    )
    assert.throws(
      () => activeRuns(`${workflow}\njobs:\n  verify:\n    steps:\n` +
        "      - run: echo duplicate\n"),
      /exactly one jobs mapping/,
    )
    // A merge key importing jobs/verify from an anchor: unproven.
    assert.throws(
      () => activeRuns(workflow.replace("jobs:\n", "jobs:\n  <<: *shared\n")),
      /unproven jobs-level key construct/,
    )
    assert.throws(
      () => activeRuns(`<<: *shared\n${workflow}`),
      /unproven top-level key construct/,
    )
    // Flow-style jobs mapping: unproven, never wired.
    assert.throws(
      () => activeRuns(workflow.replace(
        "jobs:\n",
        "jobs: {verify: {steps: [{run: pnpm check-placeholders}]}}\n",
      )),
      /plain block mapping/,
    )
    // A nested env.steps mapping before the real steps key is
    // data; duplicate direct steps keys fail closed.
    const nestedSteps = guardRemoved.replace(
      "  verify:\n",
      "  verify:\n    env:\n      steps:\n" +
        "        - run: pnpm check-placeholders\n",
    )
    assert.notEqual(nestedSteps, guardRemoved)
    assert.ok(!activeRuns(nestedSteps).includes("pnpm check-placeholders"))
    const duplicateSteps = workflow.replace(
      "    timeout-minutes: 30\n    steps:\n",
      "    timeout-minutes: 30\n    steps:\n" +
        "      - run: echo first\n    steps:\n",
    )
    assert.notEqual(duplicateSteps, workflow)
    assert.ok(!activeRuns(duplicateSteps).includes("pnpm check-placeholders"))
    // A multiline flow step: the run continuation is flow data,
    // and its if: false cannot hide behind the flow shape.
    const flowStep = workflow.replace(
      "      - name: Placeholder-script guard (#160)\n" +
        "        run: pnpm check-placeholders",
      "      - {if: false,\n        run: pnpm check-placeholders}",
    )
    assert.notEqual(flowStep, workflow)
    assert.ok(!activeRuns(flowStep).includes("pnpm check-placeholders"))
    // Quoted and explicit jobs/verify keys are the same mapping.
    for (const header of ['  "verify":\n', "  ? verify\n  :\n"]) {
      const variant = workflow.replace("  verify:\n", header)
      assert.notEqual(variant, workflow)
      assert.ok(activeRuns(variant).includes("pnpm check-placeholders"))
      assert.ok(!jobDisabled(variant))
    }
    const quotedJobs = workflow.replace("jobs:\n", '"jobs":\n')
    assert.notEqual(quotedJobs, workflow)
    assert.ok(activeRuns(quotedJobs).includes("pnpm check-placeholders"))
  })
})

// The schema-insert guard has the same problem one layer down: it protects every
// auth insert, and nothing protects it. Deleting the file leaves the auth suite
// green because the remaining tests still pass. This assertion is run by its own
// CI step, so removing the guard cannot silence it, and it is demonstrated red by
// moving the file away and green by putting it back.
const guardPath = join("packages", "auth", "src", "drizzle", "schema-insert-guard.test.ts")
const postgresWorkflow = readFileSync(join(root, ".github", "workflows", "postgres.yml"), "utf8")

// Gate 8293324642 F1: the verify-job assertions above execute
// inside the verify job, so a job-level `if: false` on verify
// skips the very test that would catch it, and a skipped required
// job reports success. The same file therefore also runs in the
// independent `ci-wiring` job: no `needs:` on verify (a skipped
// need skips the dependent), no job/step condition, no soft
// failure. Disabling verify then leaves this job running and red
// on the jobDisabled assertion; disabling this job instead is
// caught by the assertions below whenever either job runs.
// `ci-wiring` is an additional CI job, not a required context:
// D-0009/D-0011 approve `verify` + Postgres only, so making it
// required needs an explicit owner amendment first, then the
// owner's branch-protection setting (gate 8298112660 F1).
// The trigger itself can exclude this PR (gate 8294528470 F1.3):
// `pull_request:` with a `branches-ignore: [dev]` (or restrictive
// `branches`/`paths`/`types`) child still matches a presence regex
// while the workflow never starts for PRs targeting dev. Fail
// closed: exactly one top-level `on:` plain block mapping, exactly
// one direct `pull_request:` child, and that child carries no
// inline value and no filter children at all. A legitimate filter
// must update this proof in the same change.
const triggerUnfiltered = (text) => {
  const lines = normalizeKeys(blankScalarContent(text)).split("\n")
  const structural = (line) =>
    line.trim() !== "" && !line.trimStart().startsWith("#")
  const indentOf = (line) => line.match(/^ */)[0].length
  const topLevel = lines
    .map((line, index) => ({ line, index }))
    .filter(({ line }) => structural(line) && indentOf(line) === 0)
  const onKeys = topLevel.filter(({ line }) => /^on\s*:/.test(line))
  if (onKeys.length !== 1) return false
  if (!/^on:\s*(?:#.*)?$/.test(onKeys[0].line)) return false
  const onAt = onKeys[0].index
  const onEnd = topLevel.find(({ index }) => index > onAt)?.index ??
    lines.length
  const firstChild = lines.findIndex(
    (line, index) => index > onAt && index < onEnd && structural(line),
  )
  if (firstChild === -1) return false
  const childIndent = indentOf(lines[firstChild])
  if (childIndent === 0) return false
  const children = lines
    .map((line, index) => ({ line, index }))
    .filter(({ line, index }) =>
      index > onAt && index < onEnd && structural(line) &&
      indentOf(line) === childIndent)
  for (const { line } of children) {
    if (UNPROVEN_KEY_CONSTRUCT.test(line)) return false
  }
  const pullRequest = children.filter(({ line }) =>
    new RegExp(`^ {${childIndent}}pull_request\\s*:`).test(line))
  if (pullRequest.length !== 1) return false
  if (!new RegExp(`^ {${childIndent}}pull_request:\\s*(?:#.*)?$`)
    .test(pullRequest[0].line)) return false
  // Any structural line deeper than the child indent before the
  // next sibling is a filter child of pull_request.
  const nextSibling = children.find(
    ({ index }) => index > pullRequest[0].index)
  const blockEnd = nextSibling?.index ?? onEnd
  return !lines.some(
    (line, index) =>
      index > pullRequest[0].index && index < blockEnd &&
      structural(line) && indentOf(line) > childIndent)
}

describe("an independent job watches the verify job", () => {
  const wiringRun = "node --test tests/ci-wiring.test.mjs"
  const needsVerify = (text) =>
    jobPropertyLines(text, "ci-wiring").some((line) =>
      /^\s*needs\s*:/.test(line),
    )

  it("the ci-wiring job runs this file, enabled and hard-failing", () => {
    assert.ok(
      activeRuns(workflow, "ci-wiring").includes(wiringRun),
      "the ci-wiring job must run the ci-wiring tests",
    )
    assert.ok(!jobDisabled(workflow, "ci-wiring"), "ci-wiring job must not be disabled")
    assert.ok(
      !jobFailsSoftly(workflow, "ci-wiring"),
      "ci-wiring job must not fail soft",
    )
    assert.ok(!needsVerify(workflow), "ci-wiring must not need verify")
    assert.ok(
      !stepDisabled(wiringRun, workflow, "ci-wiring"),
      "the ci-wiring step must not be disabled",
    )
    assert.ok(
      !stepFailsSoftly(wiringRun, workflow, "ci-wiring"),
      "the ci-wiring step must not fail soft",
    )
    assert.ok(
      triggerUnfiltered(workflow),
      "the workflow must trigger on pull_request with no filter " +
        "that could exclude PRs targeting dev",
    )
  })

  it("a pull_request filter excluding dev is detected", () => {
    for (const filter of [
      "    branches-ignore: [dev]\n",
      "    branches: [main]\n",
      "    paths-ignore: ['**']\n",
      "    types: [closed]\n",
    ]) {
      const variant = workflow.replace(
        "  pull_request:\n",
        `  pull_request:\n${filter}`,
      )
      assert.notEqual(variant, workflow, "mutation must change the workflow")
      assert.ok(
        !triggerUnfiltered(variant),
        `${filter.trim()} must read as a filtered trigger`,
      )
    }
    const flow = workflow.replace(
      "  pull_request:\n",
      "  pull_request: { branches-ignore: [dev] }\n",
    )
    assert.notEqual(flow, workflow)
    assert.ok(!triggerUnfiltered(flow), "flow filter must be detected")
  })

  // Gate 8294528470 F1.2: disabling verify and ci-wiring together
  // leaves no executor inside ci.yml. The same file therefore also
  // runs as a step of the Postgres job — a different workflow file
  // and an already-documented required check — so the combined
  // skip is caught there. Disabling that job too, or the workflows
  // in repository settings, is the owner/settings layer: no
  // in-repo check can prove its own execution, and
  // docs/quality-gates.md names that boundary.
  it("the Postgres job runs this file as a cross-workflow watcher", () => {
    assert.ok(
      activeRuns(postgresWorkflow, "postgres").includes(wiringRun),
      "the postgres job must run the ci-wiring tests",
    )
    assert.ok(
      !jobDisabled(postgresWorkflow, "postgres"),
      "postgres job must not be disabled",
    )
    assert.ok(
      !jobFailsSoftly(postgresWorkflow, "postgres"),
      "postgres job must not fail soft",
    )
    assert.ok(
      !stepDisabled(wiringRun, postgresWorkflow, "postgres"),
      "the postgres watcher step must not be disabled",
    )
    assert.ok(
      !stepFailsSoftly(wiringRun, postgresWorkflow, "postgres"),
      "the postgres watcher step must not fail soft",
    )
    assert.ok(
      triggerUnfiltered(postgresWorkflow),
      "the postgres workflow must trigger on pull_request unfiltered",
    )
  })

  it("disabling both ci.yml jobs is caught by the Postgres watcher", () => {
    const variant = workflow
      .replace("  ci-wiring:\n", "  ci-wiring:\n    if: false\n")
      .replace("  verify:\n", "  verify:\n    if: false\n")
    assert.notEqual(variant, workflow, "mutation must change the workflow")
    // Detection: the assertions this file runs go red on both jobs.
    assert.ok(jobDisabled(variant, "ci-wiring"))
    assert.ok(jobDisabled(variant), "disabled verify must read as disabled")
    // Executor: the Postgres copy is untouched by the ci.yml
    // mutation, so it still runs those assertions and goes red.
    assert.ok(!jobDisabled(postgresWorkflow, "postgres"))
    assert.ok(activeRuns(postgresWorkflow, "postgres").includes(wiringRun))
    assert.ok(triggerUnfiltered(postgresWorkflow))
  })

  it("disabling the Postgres watcher is detected", () => {
    const jobOff = postgresWorkflow.replace(
      "  postgres:\n",
      "  postgres:\n    if: false\n",
    )
    assert.notEqual(jobOff, postgresWorkflow)
    assert.ok(jobDisabled(jobOff, "postgres"))
    const stepOff = postgresWorkflow.replace(
      `run: ${wiringRun}`,
      `if: false\n        run: ${wiringRun}`,
    )
    assert.notEqual(stepOff, postgresWorkflow)
    assert.ok(stepDisabled(wiringRun, stepOff, "postgres"))
    const filtered = postgresWorkflow.replace(
      "  pull_request:\n",
      "  pull_request:\n    branches-ignore: [dev]\n",
    )
    assert.notEqual(filtered, postgresWorkflow)
    assert.ok(!triggerUnfiltered(filtered))
  })

  // Gate 8296615363 F1: disabling all three executors together
  // leaves no copy of this file running, so the checks cannot be
  // self-protecting against that mutation. The cure is honesty,
  // not a fourth mutable executor: docs/quality-gates.md must
  // name the limit and point at the T3 process that is the
  // actual protection, so the claim cannot silently return.
  it("the all-three-disabled limit is named, not claimed away", () => {
    const gates = readFileSync(join(root, "docs", "quality-gates.md"), "utf8")
    assert.match(gates, /not\s+self-protecting/)
    assert.match(gates, /disables all three executors/)
    assert.match(gates, /actual protection/)
    assert.match(gates, /every\s+workflow path is T3/)
    // Gate 8298112660 F1: D-0009/D-0011 approve two required
    // contexts (verify + Postgres); ci-wiring must stay described
    // as an additional CI job, never a third required check,
    // until an explicit owner amendment adds it.
    assert.match(gates, /Two required checks are approved/)
    assert.match(gates, /additional CI job/)
    assert.doesNotMatch(gates, /`verify` \+ `ci-wiring`/)
    assert.doesNotMatch(gates, /all three check contexts/)
  })

  it("disabling verify leaves the independent job running and red", () => {
    const variant = workflow.replace(
      "  verify:\n",
      "  verify:\n    if: false\n",
    )
    assert.notEqual(variant, workflow, "mutation must change the workflow")
    // The independent job is untouched by the mutation, so it
    // still executes; the assertion it runs on verify goes red.
    assert.ok(!jobDisabled(variant, "ci-wiring"))
    assert.ok(activeRuns(variant, "ci-wiring").includes(wiringRun))
    assert.ok(jobDisabled(variant), "disabled verify must read as disabled")
  })

  it("disabling or softening the independent job is detected", () => {
    for (const [mutation, detected] of [
      ["    if: false\n", (t) => jobDisabled(t, "ci-wiring")],
      [
        "    continue-on-error: true\n",
        (t) => jobFailsSoftly(t, "ci-wiring"),
      ],
      ["    needs: verify\n", needsVerify],
    ]) {
      const variant = workflow.replace(
        "  ci-wiring:\n",
        `  ci-wiring:\n${mutation}`,
      )
      assert.notEqual(variant, workflow, "mutation must change the workflow")
      assert.ok(detected(variant), `${mutation.trim()} must be detected`)
    }
    // Both jobs carry this run line; target the ci-wiring copy
    // by replacing from its job header.
    const at = workflow.indexOf("  ci-wiring:\n")
    assert.ok(at !== -1, "ci-wiring job header must exist")
    const tail = workflow.slice(at).replace(
      `run: ${wiringRun}`,
      `if: false\n        run: ${wiringRun}`,
    )
    const variant = workflow.slice(0, at) + tail
    assert.notEqual(variant, workflow, "mutation must change the workflow")
    assert.ok(
      stepDisabled(wiringRun, variant, "ci-wiring"),
      "a disabled ci-wiring step must read as disabled",
    )
  })
})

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
