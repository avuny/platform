// Tests for the route-convention guard. Run with:
//   node --test tests/route-conventions.test.mjs
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, it } from "node:test"
import {
  ALLOWLIST_PATH,
  EXPECTED_DEBT,
  checkRouteConventions,
  discoverRouteFiles,
} from "./route-conventions.mjs"

const root = process.cwd()
const fixture = (name) => `tests/fixtures/route-conventions/${name}`
const read = (file) => readFileSync(join(root, file), "utf8")
const run = (files, allowlist = []) => checkRouteConventions({ files, allowlist, read })
const rules = (result) => result.violations.map((v) => v.rule).sort()

describe("discovery", () => {
  it("finds every route file in the tree, not an empty set", () => {
    const files = discoverRouteFiles(root)
    // A guard that discovers nothing always passes; pin the real set.
    assert.equal(files.length, 11)
    assert.ok(files.includes("products/erp/api/src/modules/auth/hono-routes/get-me.route.ts"))
    assert.ok(files.includes("packages/auth/src/hono-routes/sign-in.route.ts"))
  })
})

describe("the real tree", () => {
  it("passes with the allowlist, and the allowlist is exactly the pre-convention debt", () => {
    const allowlist = JSON.parse(readFileSync(join(root, ALLOWLIST_PATH), "utf8"))
    assert.deepEqual([...allowlist].sort(), [...EXPECTED_DEBT].sort())
    const result = checkRouteConventions({
      files: discoverRouteFiles(root),
      allowlist,
      read,
    })
    assert.deepEqual(result.violations, [])
    assert.equal(result.debt.length, 11)
  })

  it("fails a pre-convention route the moment its allowlist entry is removed", () => {
    const allowlist = JSON.parse(readFileSync(join(root, ALLOWLIST_PATH), "utf8")).filter(
      (entry) => !entry.endsWith("sign-in.route.ts"),
    )
    const result = checkRouteConventions({
      files: discoverRouteFiles(root),
      allowlist,
      read,
    })
    assert.equal(result.ok, false)
    assert.ok(result.violations.some((v) => v.file.endsWith("sign-in.route.ts")))
  })
})

describe("the guard bites", () => {
  it("passes a conforming route", () => {
    const result = run([fixture("conforming.route.ts")])
    assert.deepEqual(result.violations, [])
    assert.equal(result.ok, true)
  })

  it("fails a route that declares an inline body schema", () => {
    const result = run([fixture("inline-schema.route.ts")])
    assert.equal(result.ok, false)
    assert.ok(rules(result).includes("inline-schema"))
  })

  it("fails a raw request-id read spelled in mixed case", () => {
    // Headers are case-insensitive, so the rule matches case-insensitively.
    const result = run([fixture("mixed-case-request-id.route.ts")])
    assert.equal(result.ok, false)
    assert.ok(rules(result).includes("raw-request-id"))
  })

  it("fails per-route middleware mounted with app.use()", () => {
    const result = run([fixture("shared-app-use.route.ts")])
    assert.equal(result.ok, false)
    assert.ok(rules(result).includes("route-use"))
  })

  it("fails a hand-declared success response", () => {
    const result = run([fixture("missing-success-helper.route.ts")])
    assert.equal(result.ok, false)
    assert.ok(rules(result).includes("success-helper"))
  })

  it("fails a file that drops the global 500 declaration", () => {
    const result = checkRouteConventions({
      files: [fixture("conforming.route.ts")],
      allowlist: [],
      read: (file) => read(file).replace("...globalErrorResponses,", ""),
    })
    assert.ok(rules(result).includes("global-errors"))
  })
})

describe("the allowlist only shrinks", () => {
  it("fails when an entry is added that is not pre-convention debt", () => {
    const result = run([fixture("conforming.route.ts")], [
      fixture("conforming.route.ts"),
    ])
    assert.equal(result.ok, false)
    assert.deepEqual(rules(result), ["allowlist-grew"])
  })

  it("fails a stale entry that names no existing file", () => {
    const result = run([], ["packages/auth/src/hono-routes/deleted.route.ts"])
    assert.equal(result.ok, false)
    // Both halves bite: the path is stale (no such file) and it is not debt.
    assert.deepEqual(rules(result), ["allowlist-grew", "stale-allowlist"])
  })
})
