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
