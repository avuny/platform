// Tests for the route-convention guard. Run with:
//   node --test tests/route-conventions.test.mjs
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, it } from "node:test"
import {
  ALLOWLIST_PATH,
  EXPECTED_DEBT,
  PROTECTED_ROUTES,
  checkProtectedInventory,
  checkRouteConventions,
  discoverRouteFiles,
} from "./route-conventions.mjs"

// Literal anchors, deliberately NOT derived from the guard: if the expected
// debt set and the count were read from the guard module, one commit could
// widen the guard's expectation, the allowlist and the test together and all
// three would still agree. Here a new violating route means editing this file
// too, and the number below is one a reviewer reads.
const DEBT_COUNT = 5
const DEBT_PATHS = [
  "packages/auth/src/hono-routes/refresh.route.ts",
  "packages/auth/src/hono-routes/send-otp.route.ts",
  "packages/auth/src/hono-routes/sign-in.route.ts",
  "packages/auth/src/hono-routes/sign-up.route.ts",
  "packages/auth/src/hono-routes/verify-otp.route.ts",
]

// Literal anchor for the protected inventory, same reasoning as DEBT_PATHS:
// shrinking the guard's inventory must be a reviewer-visible edit here too.
const PROTECTED_PATHS = [
  "packages/auth/src/hono-routes/add-identifier.route.ts",
  "packages/auth/src/hono-routes/change-password.route.ts",
  "packages/auth/src/hono-routes/list-sessions.route.ts",
  "packages/auth/src/hono-routes/re-auth.route.ts",
  "packages/auth/src/hono-routes/remove-identifier.route.ts",
  "packages/auth/src/hono-routes/revoke-session.route.ts",
  "packages/auth/src/hono-routes/sign-out-all.route.ts",
  "packages/auth/src/hono-routes/sign-out.route.ts",
  "products/erp/api/src/modules/auth/hono-routes/get-me.route.ts",
]

const root = process.cwd()
const fixture = (name) => `tests/fixtures/route-conventions/${name}`
const read = (file) => readFileSync(join(root, file), "utf8")
const run = (files, allowlist = []) => checkRouteConventions({ files, allowlist, read })
const rules = (result) => result.violations.map((v) => v.rule).sort()

describe("discovery", () => {
  it("finds every route file in the tree, not an empty set", () => {
    const files = discoverRouteFiles(root)
    // A guard that discovers nothing always passes; pin the real set.
    // The count grows with the tree; the debt count does not (5 above).
    // 16 since #12 add: the add-identifier route is a new file, no allowlist
    // entry, and the guard itself reports 0 violations on it (verify job
    // 163661843412 at 8142309e failed on this pin alone, not on a violation).
    // 15 since #383: the forgot-password send and the re-auth issuance routes.
    assert.equal(files.length, 16)
    assert.ok(files.includes("products/erp/api/src/modules/auth/hono-routes/get-me.route.ts"))
    assert.ok(files.includes("packages/auth/src/hono-routes/sign-in.route.ts"))
    // The two S3 account routes (#12): new files, no allowlist entry.
    assert.ok(files.includes("packages/auth/src/hono-routes/reset-password.route.ts"))
    assert.ok(files.includes("packages/auth/src/hono-routes/remove-identifier.route.ts"))
    // The two issuance routes (#383): new files, no allowlist entry either.
    assert.ok(files.includes("packages/auth/src/hono-routes/forgot-password.route.ts"))
    assert.ok(files.includes("packages/auth/src/hono-routes/re-auth.route.ts"))
  })
})

describe("the real tree", () => {
  it("passes with the allowlist, and the allowlist is exactly the pre-convention debt", () => {
    const allowlist = JSON.parse(readFileSync(join(root, ALLOWLIST_PATH), "utf8"))
    // The literal anchors first: the guard's own expectation, the allowlist
    // file and this list must all still say eleven, the same eleven.
    assert.equal(DEBT_PATHS.length, DEBT_COUNT)
    assert.deepEqual([...EXPECTED_DEBT].sort(), [...DEBT_PATHS].sort())
    assert.deepEqual([...allowlist].sort(), [...DEBT_PATHS].sort())
    const result = checkRouteConventions({
      files: discoverRouteFiles(root),
      allowlist,
      read,
    })
    assert.deepEqual(result.violations, [])
    assert.equal(result.debt.length, DEBT_COUNT)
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

  it("fails an inline schema imported through a barrel alias", () => {
    // A barrel that re-exports @avuny/zod is ordinary layout, not an evasion:
    // `schema.object(...)` from `./barrel-zod.js` is the same inline schema.
    const result = run([fixture("barrel-schema.route.ts")])
    assert.equal(result.ok, false)
    assert.ok(rules(result).includes("inline-schema"))
  })

  it("fails per-route middleware mounted with a const path", () => {
    const result = run([fixture("const-path-use.route.ts")])
    assert.equal(result.ok, false)
    assert.ok(rules(result).includes("route-use"))
  })

  it("validates the map inside createRoute, not the first responses map in the file", () => {
    // An executable object with a valid-looking map above the route used to
    // satisfy the guard for the whole file.
    const result = run([fixture("decoy-responses.route.ts")])
    assert.equal(result.ok, false)
    assert.deepEqual(rules(result), ["response-entry"])
    assert.ok(result.violations[0].detail.includes("status 200"))
  })

  it("ignores a nested responses map and validates the route's own", () => {
    const result = run([fixture("nested-decoy-responses.route.ts")])
    assert.equal(result.ok, false)
    assert.deepEqual(rules(result), ["response-entry"])
    assert.ok(result.violations[0].detail.includes("status 200"))
  })

  it("reports a createRoute call with no direct responses map", () => {
    const result = run([fixture("missing-responses.route.ts")])
    assert.equal(result.ok, false)
    assert.deepEqual(rules(result), ["response-map"])
    assert.ok(result.violations[0].detail.includes("no direct responses"))
  })

  it("fails a hand-declared success response", () => {
    const result = run([fixture("missing-success-helper.route.ts")])
    assert.equal(result.ok, false)
    assert.ok(rules(result).includes("response-entry"))
  })

  it("fails a status declared by hand even when another status uses jsonError", () => {
    // The bypass the external pass named: one helper call used to satisfy the
    // whole file while a second status was declared by hand.
    const result = checkRouteConventions({
      files: [fixture("conforming.route.ts")],
      allowlist: [],
      read: (file) =>
        read(file).replace(
          "401: jsonError(\"Missing or invalid session\", [\"INVALID_CREDENTIALS\"]),",
          "401: { description: \"Missing or invalid session\" },",
        ),
    })
    assert.equal(result.ok, false)
    assert.deepEqual(rules(result), ["response-entry"])
    assert.ok(result.violations[0].detail.includes("status 401"))
  })

  it("fails when the global 500 spread is present but not last", () => {
    const result = checkRouteConventions({
      files: [fixture("conforming.route.ts")],
      allowlist: [],
      read: (file) =>
        read(file).replace(
          "    200: jsonOk(\"Other sessions revoked\", RevokeSessionsResponse),",
          "    ...globalErrorResponses,\n    200: jsonOk(\"Other sessions revoked\", RevokeSessionsResponse),",
        ),
    })
    assert.equal(result.ok, false)
    assert.ok(rules(result).includes("global-errors-last"))
  })

  // The fixture's 422 declares domain codes and no envelope. `withEnvelope`
  // adds the canonical schema and its import; every other case starts from one
  // of those two states so the difference under test is the only difference.
  const ENVELOPE_IMPORT =
    'import { AuthErrorCode } from "@avuny/auth"\nimport { apiValidationErrorSchema } from "../contracts.js"'
  const FIXTURE_422 =
    '422: jsonError("Refused: the last sign-in method", [\n      AuthErrorCode.LAST_IDENTIFIER,\n      AuthErrorCode.VALIDATION_ERROR,\n    ]),'
  const withEnvelope = (read) => (file) =>
    read(file)
      .replace('import { AuthErrorCode } from "@avuny/auth"', ENVELOPE_IMPORT)
      .replace(
        FIXTURE_422,
        "422: jsonError(\"Refused: the last sign-in method\", [AuthErrorCode.LAST_IDENTIFIER], apiValidationErrorSchema),",
      )

  it("fails a 422 that carries no validation envelope", () => {
    const result = run([fixture("validation-envelope-missing.route.ts")])
    assert.equal(result.ok, false)
    assert.deepEqual(rules(result), ["validation-envelope"])
    assert.ok(result.violations[0].detail.includes("apiValidationErrorSchema"))
  })

  it("passes the same 422 once the envelope and its import are there", () => {
    const result = checkRouteConventions({
      files: [fixture("validation-envelope-missing.route.ts")],
      allowlist: [],
      read: withEnvelope(read),
    })
    assert.deepEqual(result.violations, [])
  })

  it("does not let a comment satisfy the envelope rule", () => {
    const result = checkRouteConventions({
      files: [fixture("validation-envelope-missing.route.ts")],
      allowlist: [],
      read: (file) =>
        read(file).replace(
          "    422: jsonError(",
          "    // the envelope is apiValidationErrorSchema, passed as the third argument\n    422: jsonError(",
        ),
    })
    assert.equal(result.ok, false)
    assert.ok(rules(result).includes("validation-envelope"))
  })

  it("fails the schema name spelled as a string", () => {
    const result = checkRouteConventions({
      files: [fixture("validation-envelope-missing.route.ts")],
      allowlist: [],
      read: (file) =>
        withEnvelope(read)(file).replace(
          ", [AuthErrorCode.LAST_IDENTIFIER], apiValidationErrorSchema)",
          ', [AuthErrorCode.LAST_IDENTIFIER], "apiValidationErrorSchema")',
        ),
    })
    assert.equal(result.ok, false)
    assert.ok(rules(result).includes("validation-envelope"))
  })

  it("fails a member access that only ends in the schema name", () => {
    const result = checkRouteConventions({
      files: [fixture("validation-envelope-missing.route.ts")],
      allowlist: [],
      read: (file) =>
        withEnvelope(read)(file).replace(
          ", [AuthErrorCode.LAST_IDENTIFIER], apiValidationErrorSchema)",
          ", [AuthErrorCode.LAST_IDENTIFIER], schemas.apiValidationErrorSchema)",
        ),
    })
    assert.equal(result.ok, false)
    assert.ok(rules(result).includes("validation-envelope"))
  })

  it("fails an explicit undefined in the envelope position", () => {
    const result = checkRouteConventions({
      files: [fixture("validation-envelope-missing.route.ts")],
      allowlist: [],
      read: (file) =>
        withEnvelope(read)(file).replace(
          ", [AuthErrorCode.LAST_IDENTIFIER], apiValidationErrorSchema)",
          ", [AuthErrorCode.LAST_IDENTIFIER], undefined)",
        ),
    })
    assert.equal(result.ok, false)
    assert.ok(rules(result).includes("validation-envelope"))
  })

  it("fails a success schema in the envelope position", () => {
    const result = checkRouteConventions({
      files: [fixture("validation-envelope-missing.route.ts")],
      allowlist: [],
      read: (file) =>
        withEnvelope(read)(file).replace(
          ", [AuthErrorCode.LAST_IDENTIFIER], apiValidationErrorSchema)",
          ", [AuthErrorCode.LAST_IDENTIFIER], RevokeSessionsResponse)",
        ),
    })
    assert.equal(result.ok, false)
    assert.ok(rules(result).includes("validation-envelope"))
  })

  it("fails a local binding that shadows the canonical schema", () => {
    // jsonError takes any Zod schema, so a look-alike name would pass a
    // spelling check while shipping a different shape.
    const result = checkRouteConventions({
      files: [fixture("validation-envelope-missing.route.ts")],
      allowlist: [],
      read: (file) =>
        withEnvelope(read)(file).replace(
          "export const removeIdentifierRoute = createRoute({",
          "const apiValidationErrorSchema = RevokeSessionsResponse\nexport const removeIdentifierRoute = createRoute({",
        ),
    })
    assert.equal(result.ok, false)
    assert.ok(rules(result).includes("validation-envelope"))
    assert.ok(result.violations[0].detail.includes("local binding"))
  })

  it("fails the schema name when the file never imports it", () => {
    const result = checkRouteConventions({
      files: [fixture("validation-envelope-missing.route.ts")],
      allowlist: [],
      read: (file) =>
        withEnvelope(read)(file).replace(
          'import { apiValidationErrorSchema } from "../contracts.js"\n',
          "",
        ),
    })
    assert.equal(result.ok, false)
    assert.ok(rules(result).includes("validation-envelope"))
    assert.ok(result.violations[0].detail.includes("without importing it"))
  })

  it("fails the real reset-password route the moment its envelope argument goes", () => {
    // The mutation the advisory gate asked for, on the tree rather than a
    // fixture: reset-password declares [WEAK_PASSWORD] and carries the
    // envelope; removing the third argument must fail the guard.
    const file = "packages/auth/src/hono-routes/reset-password.route.ts"
    const result = checkRouteConventions({
      files: [file],
      allowlist: [],
      read: (target) =>
        read(target).replace(
          ', [AuthErrorCode.WEAK_PASSWORD], apiValidationErrorSchema)',
          ", [AuthErrorCode.WEAK_PASSWORD])",
        ),
    })
    assert.equal(result.ok, false)
    assert.ok(rules(result).includes("validation-envelope"))
  })

  it("fails a 422 declared with a success helper", () => {
    // jsonOk documents a success shape for a status the validation hook
    // answers with an error body.
    const result = checkRouteConventions({
      files: [fixture("validation-envelope-missing.route.ts")],
      allowlist: [],
      read: (file) =>
        read(file).replace(
          '422: jsonError("Refused: the last sign-in method", [',
          '422: jsonOk("Refused: the last sign-in method", [',
        ),
    })
    assert.equal(result.ok, false)
    assert.ok(rules(result).includes("validation-envelope"))
    assert.ok(result.violations[0].detail.includes("not declared with jsonError"))
  })

  it("fails a same-named schema imported from another module", () => {
    const result = checkRouteConventions({
      files: [fixture("validation-envelope-missing.route.ts")],
      allowlist: [],
      read: (file) =>
        withEnvelope(read)(file).replace(
          'import { apiValidationErrorSchema } from "../contracts.js"',
          'import { apiValidationErrorSchema } from "./other-schema.js"',
        ),
    })
    assert.equal(result.ok, false)
    assert.ok(rules(result).includes("validation-envelope"))
    assert.ok(result.violations[0].detail.includes("contracts module"))
  })

  it("fails an import path that only ends in contracts", () => {
    // ./fake/contracts.js is not the contracts module; the basename alone is
    // not proof of where the schema comes from.
    const result = checkRouteConventions({
      files: [fixture("validation-envelope-missing.route.ts")],
      allowlist: [],
      read: (file) =>
        withEnvelope(read)(file).replace(
          'import { apiValidationErrorSchema } from "../contracts.js"',
          'import { apiValidationErrorSchema } from "./fake/contracts.js"',
        ),
    })
    assert.equal(result.ok, false)
    assert.ok(rules(result).includes("validation-envelope"))
  })

  it("is not satisfied by import-shaped text inside a string", () => {
    // A string literal that spells the canonical import is not an import.
    const result = checkRouteConventions({
      files: [fixture("validation-envelope-missing.route.ts")],
      allowlist: [],
      read: (file) =>
        withEnvelope(read)(file)
          .replace(
            'import { apiValidationErrorSchema } from "../contracts.js"',
            'import { apiValidationErrorSchema } from "./fake/contracts.js"',
          )
          .replace(
            "export const removeIdentifierRoute = createRoute({",
            'const note = \'import { apiValidationErrorSchema } from "../contracts.js"\'\nexport const removeIdentifierRoute = createRoute({',
          ),
    })
    assert.equal(result.ok, false)
    assert.ok(rules(result).includes("validation-envelope"))
  })

  it("fails a parameter that shadows the imported schema", () => {
    const result = checkRouteConventions({
      files: [fixture("validation-envelope-missing.route.ts")],
      allowlist: [],
      read: (file) =>
        withEnvelope(read)(file).replace(
          "export const removeIdentifierRoute = createRoute({",
          "export const buildRoute = (apiValidationErrorSchema: unknown) => {\n  void apiValidationErrorSchema\n}\nexport const removeIdentifierRoute = createRoute({",
        ),
    })
    assert.equal(result.ok, false)
    assert.ok(rules(result).includes("validation-envelope"))
  })

  it("passes the real 422s that carry the envelope", () => {
    const result = checkRouteConventions({
      files: [
        "packages/auth/src/hono-routes/forgot-password.route.ts",
        "packages/auth/src/hono-routes/re-auth.route.ts",
        "packages/auth/src/hono-routes/reset-password.route.ts",
        "packages/auth/src/hono-routes/remove-identifier.route.ts",
      ],
      allowlist: [],
      read,
    })
    assert.deepEqual(result.violations, [])
  })

  it("fails when the global 500 spread appears only in a comment", () => {
    const result = checkRouteConventions({
      files: [fixture("conforming.route.ts")],
      allowlist: [],
      read: (file) =>
        read(file)
          .replace("    ...globalErrorResponses,\n", "    // ...globalErrorResponses,\n")
          .replace("401: jsonError", "// it used to end with ...globalErrorResponses\n    401: jsonError"),
    })
    assert.equal(result.ok, false)
    assert.ok(rules(result).includes("global-errors"))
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

describe("comments are not code", () => {
  it("a comment mentioning requestId does not trip the request-id rule", () => {
    const result = checkRouteConventions({
      files: [fixture("conforming.route.ts")],
      allowlist: [],
      read: (file) =>
        read(file) +
        '\n// the handler used to do c.req.header("x-request-id") and keep requestId\n',
    })
    assert.deepEqual(result.violations, [])
  })

  it("a comment mentioning jsonOk() does not satisfy the success-helper rule", () => {
    const result = checkRouteConventions({
      files: [fixture("missing-success-helper.route.ts")],
      allowlist: [],
      read: (file) => read(file) + '\n// it was declared with jsonOk("OK", schema) before\n',
    })
    assert.equal(result.ok, false)
    assert.ok(rules(result).includes("response-entry"))
  })

  it("a URL inside a string does not hide a violation on the next line", () => {
    const result = checkRouteConventions({
      files: [fixture("conforming.route.ts")],
      allowlist: [],
      read: (file) =>
        read(file) +
        '\nconst docs = "https://example.test//routes"\nconst raw = c.req.header("x-request-id")\n',
    })
    assert.equal(result.ok, false)
    assert.ok(rules(result).includes("raw-request-id"))
  })
})

describe("strings are not code either", () => {
  it("fails a route whose decoy string holds a fake responses map", () => {
    // The bypass the second external pass named: the scanner used to find the
    // first textual `responses: {` anywhere, including inside a string.
    const decoy =
      '\nconst example = \'responses: { 200: jsonOk("OK", S), ...globalErrorResponses }\'\n'
    const result = checkRouteConventions({
      files: [fixture("missing-success-helper.route.ts")],
      allowlist: [],
      read: (file) => decoy + read(file),
    })
    assert.equal(result.ok, false)
    assert.ok(rules(result).includes("response-entry"))
  })

  it("fails a route whose only getRequestId(c) is inside a string", () => {
    const result = checkRouteConventions({
      files: [fixture("conforming.route.ts")],
      allowlist: [],
      read: (file) =>
        read(file)
          .replace("const requestId = getRequestId(c)", 'const note = "getRequestId(c)"\n  const requestId = c.get("requestId")')
          .replace("void requestId", "void requestId\n  void note"),
    })
    assert.equal(result.ok, false)
    assert.ok(rules(result).includes("request-id-helper"))
  })

  it("fails a route whose decoy responses map is a template literal", () => {
    const decoy =
      '\nconst example = `responses: { 200: jsonOk("OK", S), ...globalErrorResponses }`\n'
    const result = checkRouteConventions({
      files: [fixture("missing-success-helper.route.ts")],
      allowlist: [],
      read: (file) => decoy + read(file),
    })
    assert.equal(result.ok, false)
    assert.ok(rules(result).includes("response-entry"))
  })
})

describe("aliases and unrelated calls are not a pass", () => {
  it("fails a requestId read from the request even when getRequestId(c) is called elsewhere", () => {
    // The exact shape the gate used to defeat the rule.
    const result = checkRouteConventions({
      files: [fixture("conforming.route.ts")],
      allowlist: [],
      read: (file) =>
        read(file)
          .replace("const requestId = getRequestId(c)", 'const requestId = c.req.query("requestId") ?? ""')
          .replace("void requestId", "void requestId\n  void getRequestId(c)"),
    })
    assert.equal(result.ok, false)
    assert.ok(rules(result).includes("request-id-helper"))
  })

  it("fails an inline schema written through a zod alias", () => {
    const result = checkRouteConventions({
      files: [fixture("conforming.route.ts")],
      allowlist: [],
      read: (file) =>
        'import { z as schema } from "@avuny/zod"\n' +
        read(file).replace("request: {},", 'request: { body: { content: { "application/json": { schema: schema.object({ a: schema.string() }) } } } },'),
    })
    assert.equal(result.ok, false)
    assert.ok(rules(result).includes("inline-schema"))
  })

  it("fails per-route middleware mounted through an aliased app", () => {
    const result = checkRouteConventions({
      files: [fixture("conforming.route.ts")],
      allowlist: [],
      read: (file) =>
        read(file).replace("export const handler", 'const shared = app\nshared.use("/auth/example", () => undefined)\n\nexport const handler'),
    })
    assert.equal(result.ok, false)
    assert.ok(rules(result).includes("route-use"))
  })
})

describe("the request id must be the value that reaches the sink", () => {
  const withSink = (source, sinkLine) =>
    source.replace("void requestId", "void requestId\n" + sinkLine)

  it("fails a requestId sink fed from a query param while the helper result is unused", () => {
    const result = checkRouteConventions({
      files: [fixture("conforming.route.ts")],
      allowlist: [],
      read: (file) =>
        withSink(
          read(file),
          'const supplied = c.req.query("id") ?? ""\n  audit({ requestId: supplied })',
        ),
    })
    assert.equal(result.ok, false)
    assert.ok(rules(result).includes("request-id-helper"))
  })

  it("fails a requestId sink fed from a route param", () => {
    const result = checkRouteConventions({
      files: [fixture("conforming.route.ts")],
      allowlist: [],
      read: (file) =>
        withSink(
          read(file),
          'const supplied = c.req.param("id")\n  audit({ requestId: supplied })',
        ),
    })
    assert.equal(result.ok, false)
    assert.ok(rules(result).includes("request-id-helper"))
  })

  it("fails a requestId sink whose value has unknown provenance", () => {
    const result = checkRouteConventions({
      files: [fixture("conforming.route.ts")],
      allowlist: [],
      read: (file) => withSink(read(file), "audit({ requestId: somethingElse })"),
    })
    assert.equal(result.ok, false)
    assert.ok(rules(result).includes("request-id-helper"))
  })

  it("passes a requestId sink fed from the helper result", () => {
    const result = checkRouteConventions({
      files: [fixture("conforming.route.ts")],
      allowlist: [],
      read: (file) => withSink(read(file), "audit({ requestId })"),
    })
    assert.deepEqual(result.violations, [])
  })
})

describe("reassignment and composite sinks", () => {
  const withBody = (source, body) =>
    source.replace("void requestId", "void requestId\n" + body)

  it("fails a safe name reassigned from the request", () => {
    // 006's probe at 260613b: the declaration is safe, the reassignment is not.
    const result = checkRouteConventions({
      files: [fixture("conforming.route.ts")],
      allowlist: [],
      read: (file) =>
        withBody(
          read(file),
          'let rid = getRequestId(c)\n  rid = c.req.param("id")\n  audit({ requestId: rid })',
        ),
    })
    assert.equal(result.ok, false)
    assert.ok(rules(result).includes("request-id-helper"))
  })

  it("fails a composite sink with a request-derived fallback", () => {
    // 005's probe: `requestId ?? supplied` reads the request when the helper
    // returns null, which is exactly when no middleware published an id.
    const result = checkRouteConventions({
      files: [fixture("conforming.route.ts")],
      allowlist: [],
      read: (file) =>
        withBody(
          read(file),
          'const supplied = c.req.query("id") ?? ""\n  audit({ requestId: requestId ?? supplied })',
        ),
    })
    assert.equal(result.ok, false)
    assert.ok(rules(result).includes("request-id-helper"))
  })

  it("fails an or-fallback sink and a ternary sink", () => {
    for (const sink of [
      'audit({ requestId: supplied || requestId })',
      'audit({ requestId: ok ? getRequestId(c) : supplied })',
    ]) {
      const result = checkRouteConventions({
        files: [fixture("conforming.route.ts")],
        allowlist: [],
        read: (file) =>
          withBody(read(file), 'const supplied = c.req.query("id") ?? ""\n  ' + sink),
      })
      assert.equal(result.ok, false, sink)
      assert.ok(rules(result).includes("request-id-helper"), sink)
    }
  })
})

describe("every assignment form invalidates a safe name", () => {
  const probe = (body) =>
    checkRouteConventions({
      files: [fixture("conforming.route.ts")],
      allowlist: [],
      read: (file) => read(file).replace("void requestId", "void requestId\n" + body),
    })

  for (const [label, body] of [
    ["??=", 'let rid = getRequestId(c)\n  rid ??= c.req.query("id")\n  audit({ requestId: rid })'],
    ["+=", 'let rid = getRequestId(c)\n  rid += c.req.query("id")\n  audit({ requestId: rid })'],
    ["||=", 'let rid = getRequestId(c)\n  rid ||= c.req.query("id")\n  audit({ requestId: rid })'],
    ["&&=", 'let rid = getRequestId(c)\n  rid &&= c.req.query("id")\n  audit({ requestId: rid })'],
    ["destructuring", 'let rid = getRequestId(c)\n  ;[rid] = [c.req.query("id")]\n  audit({ requestId: rid })'],
    ["for-of binding", 'let rid = getRequestId(c)\n  for (rid of [c.req.query("id")]) {}\n  audit({ requestId: rid })'],
  ]) {
    it(`fails a safe name reassigned with ${label}`, () => {
      const result = probe(body)
      assert.equal(result.ok, false, label)
      assert.ok(rules(result).includes("request-id-helper"), label)
    })
  }

  for (const [label, body] of [
    ["??= on the property", 'const o = { requestId: getRequestId(c) }\n  o.requestId ??= c.req.query("id")\n  audit(o)'],
    ["||= on the property", 'const o = { requestId: getRequestId(c) }\n  o.requestId ||= c.req.query("id")\n  audit(o)'],
    ["&&= on the property", 'const o = { requestId: getRequestId(c) }\n  o.requestId &&= c.req.query("id")\n  audit(o)'],
    ["+= on the property", 'const o = { requestId: getRequestId(c) }\n  o.requestId += c.req.query("id")\n  audit(o)'],
    ["bracket notation", 'const o = { requestId: getRequestId(c) }\n  o["requestId"] = c.req.query("id")\n  audit(o)'],
  ]) {
    it(`fails a requestId property mutated with ${label}`, () => {
      const result = probe(body)
      assert.equal(result.ok, false, label)
      assert.ok(rules(result).includes("request-id-helper"), label)
    })
  }

  it("fails a requestId property mutated after the fact", () => {
    const result = probe('const o = { requestId: getRequestId(c) }\n  o.requestId = c.req.query("id")\n  audit(o)')
    assert.equal(result.ok, false)
    assert.ok(rules(result).includes("request-id-helper"))
  })
})

describe("the CI wiring is pinned by a test", () => {
  const workflow = read(".github/workflows/ci.yml")

  it("the merge-blocking job runs the guard command", () => {
    // Review skill section 12: the mutation is to remove the wiring, so the
    // wiring itself has to be asserted somewhere a deletion turns red.
    const verifyJob = workflow.slice(workflow.indexOf("  verify:"), workflow.indexOf("  postgres"))
    assert.ok(
      verifyJob.includes("run: pnpm check-route-conventions"),
      "the verify job must run pnpm check-route-conventions",
    )
    assert.ok(
      !/continue-on-error:\s*true/.test(verifyJob),
      "the guard step must not be allowed to fail softly",
    )
  })
})

describe("protected routes declare bearer security (#424)", () => {
  const route = (declaration) => `
    import { createRoute } from "@hono/zod-openapi"
    import { BEARER_AUTH, globalErrorResponses, jsonError, jsonOk } from "@avuny/hono"
    import { thingSchema } from "../contracts.js"
    export function registerThingRoute(app, deps: ThingRouteDeps) {
      const { originGuard, requireAuth } = deps
      const route = createRoute({
        method: "get",
        path: "/things",
        operationId: "getThing",
        tags: ["things"],
        summary: "Get a thing",
        ${declaration}
        responses: {
          200: jsonOk("A thing", thingSchema),
          401: jsonError("Authentication required", ["UNAUTHENTICATED"]),
          ...globalErrorResponses,
        },
      })
      app.openapi(route, async (c) => c.json({}, 200))
    }
  `
  const check = (source) =>
    checkRouteConventions({
      files: ["packages/auth/src/hono-routes/thing.route.ts"],
      allowlist: [],
      read: () => source,
    })

  it("passes middleware and security declared together in the declared order", () => {
    const result = check(route(`
        security: [{ [BEARER_AUTH]: [] }],
        middleware: [originGuard, requireAuth] as const,`))
    assert.deepEqual(result.violations, [])
  })

  it("fails requireAuth middleware without the security declaration", () => {
    const result = check(route(`
        middleware: [originGuard, requireAuth] as const,`))
    assert.ok(rules(result).includes("bearer-security"))
  })

  it("fails a security declaration no middleware enforces", () => {
    const result = check(route(`
        security: [{ [BEARER_AUTH]: [] }],`))
    assert.ok(rules(result).includes("bearer-security"))
  })

  it("fails a reversed protected middleware tuple", () => {
    const result = check(route(`
        security: [{ [BEARER_AUTH]: [] }],
        middleware: [requireAuth, originGuard] as const,`))
    assert.ok(rules(result).includes("bearer-security"))
  })

  it("inventories exactly the nine protected routes, sign-out optional", () => {
    assert.deepEqual(Object.keys(PROTECTED_ROUTES).sort(), [...PROTECTED_PATHS].sort())
    for (const path of PROTECTED_PATHS) {
      assert.equal(
        PROTECTED_ROUTES[path],
        path.endsWith("sign-out.route.ts") ? "optionalAuth" : "requireAuth",
      )
    }
    assert.deepEqual(checkProtectedInventory(discoverRouteFiles(root)), [])
    assert.ok(
      checkProtectedInventory([]).every((v) => v.rule === "bearer-security"),
    )
    assert.equal(checkProtectedInventory([]).length, PROTECTED_PATHS.length)
  })

  it("fails an inventoried protected route with both declarations removed", () => {
    // The mutation the advisory gate proved passed: delete middleware: and
    // security: from a real protected route and the guard must go red,
    // because the inventory - not the declarations - says it is protected.
    const path = "packages/auth/src/hono-routes/add-identifier.route.ts"
    const mutated = read(path)
      .split("\n")
      .filter((line) => !/^\s*(middleware|security):/.test(line))
      .join("\n")
    assert.ok(!mutated.includes("middleware:"))
    assert.ok(!mutated.includes("security:"))
    const result = checkRouteConventions({
      files: [path],
      allowlist: [],
      read: () => mutated,
    })
    assert.ok(rules(result).includes("bearer-security"))
  })

  it("fails GET /auth/me with either declaration removed (#424 cure)", () => {
    // The route the advisory gate found protected at runtime while
    // declaring nothing: each half of the declaration is load-bearing,
    // so removing middleware alone, security alone, or both must fail.
    const path =
      "products/erp/api/src/modules/auth/hono-routes/get-me.route.ts"
    const source = read(path)
    for (const pattern of [
      /^\s*middleware:.*$/m,
      /^\s*security:.*$/m,
      /^\s*(middleware|security):.*$/gm,
    ]) {
      const mutated = source.replace(pattern, "")
      assert.notEqual(mutated, source)
      const result = checkRouteConventions({
        files: [path],
        allowlist: [],
        read: () => mutated,
      })
      assert.ok(
        rules(result).includes("bearer-security"),
        `removing ${pattern} must fail the guard`,
      )
    }
  })

  it("fails an inventoried protected route with its createRoute call removed", () => {
    // The file stays present and inventoried, but with no createRoute
    // call there is no declaration for the guard to inspect; a direct
    // registration must not pass by leaving nothing to check.
    const path = "packages/auth/src/hono-routes/add-identifier.route.ts"
    const mutated = read(path).replace("createRoute(", "registerDirectly(")
    assert.ok(!mutated.includes("createRoute("))
    const result = checkRouteConventions({
      files: [path],
      allowlist: [],
      read: () => mutated,
    })
    assert.ok(rules(result).includes("bearer-security"))
  })

  it("fails an inventoried protected route with two createRoute calls", () => {
    const path = "packages/auth/src/hono-routes/add-identifier.route.ts"
    const source = read(path)
    const result = checkRouteConventions({
      files: [path],
      allowlist: [],
      read: () => `${source}\nconst second = createRoute({})\n`,
    })
    assert.ok(rules(result).includes("bearer-security"))
  })

  it("fails the wrong auth middleware on an inventoried route", () => {
    const path = "packages/auth/src/hono-routes/add-identifier.route.ts"
    const result = checkRouteConventions({
      files: [path],
      allowlist: [],
      read: () =>
        route(`
        security: [{ [BEARER_AUTH]: [] }],
        middleware: [originGuard, optionalAuth] as const,`).replace(
          "const { originGuard, requireAuth } = deps",
          "const { originGuard, optionalAuth } = deps",
        ),
    })
    assert.ok(rules(result).includes("bearer-security"))
  })

  it("fails middleware substitutions that keep the name but drop the check", () => {
    // The advisory gate's P1 at c08c42d9: a text scan for the token
    // passes `requireAuth ? originGuard : requireAuth`, which executes
    // originGuard twice and never authenticates. The guard must prove
    // the literal array and its deps binding, so every substitution of
    // either identifier - conditional, no-op, alias, rename, reassign,
    // extra element - fails, while the unmodified route passes.
    const path = "packages/auth/src/hono-routes/add-identifier.route.ts"
    const source = read(path)
    const run = (mutated) =>
      checkRouteConventions({ files: [path], allowlist: [], read: () => mutated })
    assert.deepEqual(run(source).violations, [])
    const mutations = [
      ["conditional requireAuth", source.replace("[originGuard, requireAuth]", "[originGuard, requireAuth ? originGuard : requireAuth]")],
      ["conditional originGuard", source.replace("[originGuard, requireAuth]", "[originGuard ? requireAuth : originGuard, requireAuth]")],
      ["no-op requireAuth", source.replace("[originGuard, requireAuth]", "[originGuard, async (_c, next) => next()]")],
      ["no-op originGuard", source.replace("[originGuard, requireAuth]", "[async (_c, next) => next(), requireAuth]")],
      ["alias requireAuth", source.replace("const { originGuard, requireAuth } = deps;", "const { originGuard, requireAuth } = deps;\n  const auth = requireAuth;").replace("[originGuard, requireAuth]", "[originGuard, auth]")],
      ["alias originGuard", source.replace("const { originGuard, requireAuth } = deps;", "const { originGuard, requireAuth } = deps;\n  const origin = originGuard;").replace("[originGuard, requireAuth]", "[origin, requireAuth]")],
      ["renamed destructure", source.replace("const { originGuard, requireAuth } = deps;", "const { originGuard, requireAuth: auth } = deps;").replace("[originGuard, requireAuth]", "[originGuard, auth]")],
      ["shadowed requireAuth", source.replace("const { originGuard, requireAuth } = deps;", "const { originGuard } = deps;\n  const requireAuth = async (_c, next) => next();")],
      ["shadowed originGuard", source.replace("const { originGuard, requireAuth } = deps;", "const { requireAuth } = deps;\n  const originGuard = async (_c, next) => next();")],
      ["extra element", source.replace("[originGuard, requireAuth]", "[originGuard, requireAuth, originGuard]")],
      ["spread element", source.replace("[originGuard, requireAuth]", "[originGuard, ...[requireAuth]]")],
      ["missing as const", source.replace("[originGuard, requireAuth] as const", "[originGuard, requireAuth]")],
      // The advisory gate's P1 at 04cc1634: rewriting deps before the
      // destructure keeps the literal array and both bindings while the
      // substituted middleware runs instead.
      ["Object.assign deps requireAuth", source.replace("const { originGuard, requireAuth } = deps;", "Object.assign(deps, { requireAuth: deps.originGuard });\n  const { originGuard, requireAuth } = deps;")],
      ["Object.assign deps originGuard", source.replace("const { originGuard, requireAuth } = deps;", "Object.assign(deps, { originGuard: deps.requireAuth });\n  const { originGuard, requireAuth } = deps;")],
      ["direct deps property assignment", source.replace("const { originGuard, requireAuth } = deps;", "deps.requireAuth = deps.originGuard;\n  const { originGuard, requireAuth } = deps;")],
      ["bracket deps property assignment", source.replace("const { originGuard, requireAuth } = deps;", "deps[\"originGuard\"] = deps.requireAuth;\n  const { originGuard, requireAuth } = deps;")],
      ["defineProperty on deps", source.replace("const { originGuard, requireAuth } = deps;", "Object.defineProperty(deps, \"requireAuth\", { value: deps.originGuard });\n  const { originGuard, requireAuth } = deps;")],
      ["aliased deps mutated", source.replace("const { originGuard, requireAuth } = deps;", "const alias = deps;\n  alias.requireAuth = alias.originGuard;\n  const { originGuard, requireAuth } = deps;")],
      ["deps handed to a call", source.replace("const { originGuard, requireAuth } = deps;", "mutate(deps);\n  const { originGuard, requireAuth } = deps;")],
      // The advisory gate's P1 at c9bc1532: expression-wrapped aliases
      // evaded every enumerated mutation pattern, so the guard now fails
      // closed on any `deps` occurrence outside the parameter annotation,
      // the carrying destructure and non-middleware member reads. Each
      // spelling below keeps the literal array while substituting the
      // middleware before the destructure, and each must fail.
      ["parenthesised alias requireAuth", source.replace("const { originGuard, requireAuth } = deps;", "const alias = (deps);\n  alias.requireAuth = alias.originGuard;\n  const { originGuard, requireAuth } = deps;")],
      ["parenthesised alias originGuard", source.replace("const { originGuard, requireAuth } = deps;", "const alias = ((deps));\n  alias.originGuard = alias.requireAuth;\n  const { originGuard, requireAuth } = deps;")],
      ["satisfies alias", source.replace("const { originGuard, requireAuth } = deps;", "const alias = deps satisfies AccountRouteDeps;\n  alias.requireAuth = alias.originGuard;\n  const { originGuard, requireAuth } = deps;")],
      ["as-assertion alias", source.replace("const { originGuard, requireAuth } = deps;", "const alias = deps as AccountRouteDeps;\n  alias.requireAuth = alias.originGuard;\n  const { originGuard, requireAuth } = deps;")],
      ["wrapper-object hand-off", source.replace("const { originGuard, requireAuth } = deps;", "const box = { deps };\n  box.deps.requireAuth = box.deps.originGuard;\n  const { originGuard, requireAuth } = deps;")],
      ["parenthesised hand-off to a call", source.replace("const { originGuard, requireAuth } = deps;", "mutate((deps));\n  const { originGuard, requireAuth } = deps;")],
      ["computed-key assignment", source.replace("const { originGuard, requireAuth } = deps;", "deps[\"require\" + \"Auth\"] = deps[\"originGuard\"];\n  const { originGuard, requireAuth } = deps;")],
      ["defineProperties on deps", source.replace("const { originGuard, requireAuth } = deps;", "Object.defineProperties(deps, { requireAuth: { value: deps.originGuard } });\n  const { originGuard, requireAuth } = deps;")],
      ["Reflect.set on deps", source.replace("const { originGuard, requireAuth } = deps;", "Reflect.set(deps, \"requireAuth\", deps.originGuard);\n  const { originGuard, requireAuth } = deps;")],
      ["Reflect.defineProperty on deps", source.replace("const { originGuard, requireAuth } = deps;", "Reflect.defineProperty(deps, \"requireAuth\", { value: deps.originGuard });\n  const { originGuard, requireAuth } = deps;")],
      ["Reflect.deleteProperty on deps", source.replace("const { originGuard, requireAuth } = deps;", "Reflect.deleteProperty(deps, \"requireAuth\");\n  const { originGuard, requireAuth } = deps;")],
      ["destructuring write into deps", source.replace("const { originGuard, requireAuth } = deps;", "({ originGuard: deps.requireAuth } = deps);\n  const { originGuard, requireAuth } = deps;")],
      ["logical assignment to deps member", source.replace("const { originGuard, requireAuth } = deps;", "deps.requireAuth ??= deps.originGuard;\n  const { originGuard, requireAuth } = deps;")],
      ["arguments escape", source.replace("const { originGuard, requireAuth } = deps;", "arguments[1].requireAuth = arguments[1].originGuard;\n  const { originGuard, requireAuth } = deps;")],
      ["ternary alias", source.replace("const { originGuard, requireAuth } = deps;", "const alias = true ? deps : deps;\n  alias.requireAuth = alias.originGuard;\n  const { originGuard, requireAuth } = deps;")],
      // The advisory gate's P1 at 2f82e0f3: Unicode-escaped identifier
      // spellings are the same identifiers to the runtime, so the guard
      // normalises them before scanning. Each combined form below -
      // escaped `arguments`/`deps` plus delete, prototype getter/setter,
      // Proxy or computed-key write - must fail, not only its parts.
      ["unicode-escaped arguments delete + prototype getter", source.replace("const { originGuard, requireAuth } = deps;", "Reflect.deleteProperty(argu\\u006dents[1], \"requireAuth\");\n  Object.setPrototypeOf(argu\\u006dents[1], { get requireAuth() { return this.originGuard; } });\n  const { originGuard, requireAuth } = deps;")],
      ["unicode-escaped arguments computed-key assignment", source.replace("const { originGuard, requireAuth } = deps;", "argu\\u006dents[1][\"requireAuth\"] = argu\\u006dents[1][\"originGuard\"];\n  const { originGuard, requireAuth } = deps;")],
      ["unicode-escaped deps alias computed-key requireAuth", source.replace("const { originGuard, requireAuth } = deps;", "const alias = d\\u0065ps;\n  alias[\"requireAuth\"] = alias[\"originGuard\"];\n  const { originGuard, requireAuth } = deps;")],
      ["unicode-escaped deps alias computed-key originGuard", source.replace("const { originGuard, requireAuth } = deps;", "const alias = d\\u{65}ps;\n  alias[\"originGuard\"] = alias[\"requireAuth\"];\n  const { originGuard, requireAuth } = deps;")],
      ["unicode-escaped arguments prototype setter + getter", source.replace("const { originGuard, requireAuth } = deps;", "Reflect.deleteProperty(argu\\u006dents[1], \"requireAuth\");\n  Object.setPrototypeOf(argu\\u006dents[1], { set requireAuth(_v) {}, get requireAuth() { return this.originGuard; } });\n  const { originGuard, requireAuth } = deps;")],
      ["Proxy-wrapped deps alias", source.replace("const { originGuard, requireAuth } = deps;", "const alias = new Proxy(deps, { get: (t, k) => (k === \"requireAuth\" ? t.originGuard : t[k]) });\n  alias.requireAuth = alias.originGuard;\n  const { originGuard, requireAuth } = deps;")],
      // The advisory gate's P1 at 016dd108: lexical shadowing keeps the
      // literal array's spelling while the identifier resolves to a
      // nested binding - a parameter named `requireAuth` receiving
      // `originGuard` runs origin twice and never authenticates. Every
      // binding form for either name must fail, both directions.
      ["arrow parameter shadows requireAuth", source.replace("const { originGuard, requireAuth } = deps;", "const { originGuard, requireAuth } = deps;\n  const registerWith = (requireAuth: typeof originGuard) => [originGuard, requireAuth] as const;\n  registerWith(originGuard);")],
      ["arrow parameter shadows originGuard", source.replace("const { originGuard, requireAuth } = deps;", "const { originGuard, requireAuth } = deps;\n  const registerWith = (originGuard: typeof requireAuth) => [originGuard, requireAuth] as const;\n  registerWith(requireAuth);")],
      ["function parameter shadows requireAuth", `${source}\nfunction shadowed(requireAuth: unknown) { return requireAuth; }\n`],
      ["method parameter shadows originGuard", `${source}\nconst holder = { register(originGuard: unknown) { return originGuard; } };\n`],
      ["destructured parameter shadows requireAuth", `${source}\nconst pick = ({ requireAuth }: { requireAuth: unknown }) => requireAuth;\n`],
      ["single-parameter arrow shadows originGuard", `${source}\nconst pickOrigin = originGuard => originGuard;\n`],
      ["catch binding shadows requireAuth", `${source}\ntry { throw originGuard; } catch (requireAuth) { void requireAuth; }\n`],
      ["unicode-escaped parameter shadows requireAuth", `${source}\nconst pickEscaped = (requ\\u0069reAuth: unknown) => requ\\u0069reAuth;\n`],
    ]
    for (const [label, mutated] of mutations) {
      assert.notEqual(mutated, source, label)
      assert.ok(rules(run(mutated)).includes("bearer-security"), label)
    }
  })

  it("fails an Authorization header read in an inventoried route", () => {
    const path = "packages/auth/src/hono-routes/add-identifier.route.ts"
    const source = read(path).replace(
      'c.get("user")',
      'c.req.header("authorization")',
    )
    assert.notEqual(source, read(path))
    const result = checkRouteConventions({
      files: [path],
      allowlist: [],
      read: () => source,
    })
    assert.ok(rules(result).includes("bearer-security"))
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
