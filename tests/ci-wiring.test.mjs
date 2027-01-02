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

// The job block, not the file: an env key above the auth step in some other job
// satisfies a file-order check while the job that runs the suite has nothing.
const postgresJobBlock = (workflowText) => {
  const lines = workflowText.split("\n")
  const starts = lines.reduce((acc, line, index) => (/^  postgres:\s*$/.test(line) ? [...acc, index] : acc), [])
  if (starts.length !== 1) return null // absent, or duplicated and therefore ambiguous
  const start = starts[0]
  let end = lines.length
  for (let index = start + 1; index < lines.length; index += 1) {
    if (/^  [A-Za-z0-9_-]+:\s*$/.test(lines[index])) {
      end = index
      break
    }
  }
  return lines.slice(start, end)
}

// The job's OWN env mapping, not every env in the job: a DATABASE_URL under a
// sibling step's `env:` is not inherited by the auth step, and searching the whole
// job block for the key was a hole this test could not see.
const jobEnvBlock = (jobLines) => {
  const start = jobLines.findIndex((line) => /^    env:\s*$/.test(line))
  if (start === -1) return []
  const block = []
  for (let index = start + 1; index < jobLines.length; index += 1) {
    const line = jobLines[index]
    if (!line.trim()) continue
    if (/^ {0,4}\S/.test(line)) break // back out to job level
    block.push(line)
  }
  return block
}

// The mapping key of a `key: value` line, with the spellings YAML allows around
// the key normalised away: `if`, `"if"`, `'if'` and `if :` all parse to the same
// key and mean the same thing to the runner, so a guard that matched raw text
// would be walked around by a quote or a space.
const mappingKey = (line) => {
  // A step's own dash line can carry a key inline - `- if: ${{ false }}` - and the
  // runner reads it as that step's key, so the dash is spelling, not structure.
  const stripped = line.replace(/^(\s*)-\s+/, "$1")
  const match = /^\s*(["']?)([A-Za-z0-9_-]+)\1\s*:/.exec(stripped)
  return match ? match[2] : null
}

const CONTROL_KEYS = ["if", "continue-on-error"]

// Lines carrying a control key, whatever its spelling.
const controlKeyLines = (lines) => lines.filter((line) => CONTROL_KEYS.includes(mappingKey(line)))

// The job's own execution controls, at job indent. A job-level `if:` skips the
// whole Postgres proof - a skipped required check reports success - and a
// job-level `continue-on-error:` lets a failed job pass the workflow. Both sit
// outside the auth step, so a step-only check cannot see them.
const jobControlLines = (jobLines) => controlKeyLines(jobLines.filter((line) => /^ {4}\S/.test(line)))

// Anchors, aliases and merge keys move a value to somewhere a line reader cannot
// follow: `<<: *skip` copies a condition in from elsewhere in the file. Refuse
// them rather than guess - a workflow that needs them needs the parsed
// assertion, and a guard that fails loudly beats one that passes wrongly.
const unresolvableYaml = (lines) =>
  lines.filter(
    (line) =>
      // an anchor or alias where a value starts, at a key or a list item
      /^\s*(?:-\s+)?["\']?[A-Za-z0-9_-]+["\']?\s*:\s*[&*][A-Za-z0-9_-]/.test(line) ||
      /^\s*-\s*[&*][A-Za-z0-9_-]/.test(line) ||
      // a merge key
      /^\s*<<\s*:/.test(line),
  )

// The step that runs the auth tests, sliced the way the runner reads it: from its
// `- ` marker to the next one at the same indent.
const authStepBlock = (jobLines) => {
  const runAt = jobLines.findIndex((line) => /^\s*run:\s*pnpm --filter @avuny\/auth test\s*$/.test(line))
  if (runAt === -1) return null
  let start = runAt
  while (start > 0 && !/^\s*- /.test(jobLines[start])) start -= 1
  let end = jobLines.length
  for (let index = start + 1; index < jobLines.length; index += 1) {
    if (/^\s*- /.test(jobLines[index])) {
      end = index
      break
    }
  }
  return jobLines.slice(start, end)
}

const setsDatabaseUrl = (lines) =>
  lines.some((line) => {
    const match = /^\s*DATABASE_URL:\s*(.*)$/.exec(line)
    if (!match) return false
    // Strip a trailing comment, then surrounding quotes: `DATABASE_URL: ""` and
    // `DATABASE_URL: ''` are set-but-empty, and the suite skips on them exactly as
    // it does with no env at all.
    const value = match[1].replace(/\s+#.*$/, "").trim()
    const unquoted = value.replace(/^(["'])(.*)\1$/, "$2")
    return unquoted.length > 0
  })

// Factored so a mutation can be handed to it and expected to throw, which is what
// makes the mutation cases prove the assertion rather than re-run its regex.
const assertSigninWiring = (workflowText) => {
  const jobLines = postgresJobBlock(workflowText)
  assert.ok(jobLines !== null, "the workflow must have exactly one postgres job")
  const step = authStepBlock(jobLines)
  assert.ok(step !== null, "the postgres job must run the auth tests as its own step command")
  assert.ok(
    setsDatabaseUrl(jobEnvBlock(jobLines)) || setsDatabaseUrl(step),
    "the auth test step must inherit a non-empty DATABASE_URL from the job env or set it on the step",
  )
  // Any condition or soft-fail on this step is refused, in every spelling: a
  // value that skips or swallows the suite counts the same as the literal, and
  // so does a quoted key or a space before the colon.
  assert.ok(
    !controlKeyLines(step).some((line) => mappingKey(line) === "if"),
    "the auth step must be unconditional",
  )
  assert.ok(
    !controlKeyLines(step).some((line) => mappingKey(line) === "continue-on-error"),
    "the auth step must not be allowed to fail softly",
  )
  // And the job that owns the step: a condition or a soft-fail there skips or
  // swallows the entire Postgres proof while every step-level check still passes.
  assert.ok(
    !jobControlLines(jobLines).some((line) => mappingKey(line) === "if"),
    "the postgres job itself must not be conditional",
  )
  assert.ok(
    !jobControlLines(jobLines).some((line) => mappingKey(line) === "continue-on-error"),
    "the postgres job itself must not be allowed to fail softly",
  )
  // And the YAML a line reader cannot resolve at all: fail closed on it.
  assert.deepEqual(
    unresolvableYaml(jobLines),
    [],
    "the postgres job must not use YAML anchors, aliases or merge keys - the guard reads lines, and those move values it cannot follow",
  )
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
      /(\n\s*run: pnpm --filter @avuny\/auth test)/,
      "\n        run: rm -f *tmp$1",
    )
    assertSigninWiring(glob)
  })

  it("the assertion fails on YAML it cannot follow, rather than passing it", () => {
    // `<<: *skip` copies a condition in from elsewhere in the file, where a line
    // reader never looks. Failing loudly is the only honest answer: the parsed
    // assertion owns this syntax, and a silent pass is the one outcome that
    // cannot be recovered from.
    const merged = postgresWorkflowText.replace(/(\n  postgres:\n)/, "$1    <<: *skip\n")
    assert.throws(() => assertSigninWiring(merged), /anchors, aliases or merge keys/)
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
    assert.throws(() => assertSigninWiring(withoutJobEnv), /inherit a non-empty DATABASE_URL/)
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
    assert.throws(() => assertSigninWiring(duplicated), /exactly one postgres job/)
  })

  it("the selection check rejects a vitest exclusion of this file", () => {
    assert.equal(guardSelected(SIGNIN_RELATIVE, { present: false, globs: null }, { present: true, globs: ["src/drizzle/**"] }), false)
  })
})
