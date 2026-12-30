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

// Literal anchors, deliberately NOT derived from the guard: if the expected
// debt set and the count were read from the guard module, one commit could
// widen the guard's expectation, the allowlist and the test together and all
// three would still agree. Here a new violating route means editing this file
// too, and the number below is one a reviewer reads.
const DEBT_COUNT = 11
const DEBT_PATHS = [
  "packages/auth/src/hono-routes/change-password.route.ts",
  "packages/auth/src/hono-routes/list-sessions.route.ts",
  "packages/auth/src/hono-routes/refresh.route.ts",
  "packages/auth/src/hono-routes/revoke-session.route.ts",
  "packages/auth/src/hono-routes/send-otp.route.ts",
  "packages/auth/src/hono-routes/sign-in.route.ts",
  "packages/auth/src/hono-routes/sign-out-all.route.ts",
  "packages/auth/src/hono-routes/sign-out.route.ts",
  "packages/auth/src/hono-routes/sign-up.route.ts",
  "packages/auth/src/hono-routes/verify-otp.route.ts",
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
    // The count grows with the tree; the debt count does not (11 above).
    // 15 since #383: the forgot-password send and the re-auth issuance routes.
    assert.equal(files.length, 15)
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

  it("fails a 422 that declares VALIDATION_ERROR without the validation envelope", () => {
    // The code tells the client a validation error is possible; without the
    // envelope the response has nowhere to put the field detail (#394).
    const result = run([fixture("validation-envelope-missing.route.ts")])
    assert.equal(result.ok, false)
    assert.deepEqual(rules(result), ["validation-envelope"])
    assert.ok(result.violations[0].detail.includes("apiValidationErrorSchema"))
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

  it("sees a code spelled as a string literal, not only the AuthErrorCode member", () => {
    const result = checkRouteConventions({
      files: [fixture("validation-envelope-missing.route.ts")],
      allowlist: [],
      read: (file) =>
        read(file).replace(
          "AuthErrorCode.VALIDATION_ERROR,\n    ]",
          "\"VALIDATION_ERROR\",\n    ]",
        ),
    })
    assert.equal(result.ok, false)
    assert.ok(rules(result).includes("validation-envelope"))
  })

  it("is not fooled by a closing parenthesis inside a description", () => {
    // callArguments used to stop at the `)` in the string, the entry parsed as
    // null, and the missing envelope went unreported.
    const result = checkRouteConventions({
      files: [fixture("validation-envelope-missing.route.ts")],
      allowlist: [],
      read: (file) =>
        read(file).replace(
          '200: jsonOk("Identifier removed", RevokeSessionsResponse)',
          '200: jsonOk("Identifier removed :)", RevokeSessionsResponse)',
        ),
    })
    assert.equal(result.ok, false)
    assert.ok(rules(result).includes("validation-envelope"))
  })

  it("is not fooled by a string that looks like a createRoute call", () => {
    const result = checkRouteConventions({
      files: [fixture("validation-envelope-missing.route.ts")],
      allowlist: [],
      read: (file) =>
        read(file).replace(
          "export const removeIdentifierRoute = createRoute({",
          'const note = "the shape is createRoute({}) in every route file"\nexport const removeIdentifierRoute = createRoute({',
        ),
    })
    assert.equal(result.ok, false)
    // Exactly one rule fires: the string must not also add a bogus map, which
    // is what the previous version of this test could not tell apart.
    assert.deepEqual(rules(result), ["validation-envelope"])
  })

  it("a string mentioning createRoute does not false-fail a conforming route", () => {
    const result = checkRouteConventions({
      files: [fixture("conforming.route.ts")],
      allowlist: [],
      read: (file) =>
        read(file).replace(
          "export const revokeSessionsRoute = createRoute({",
          'const note = "the shape is createRoute({}) in every route file"\nexport const revokeSessionsRoute = createRoute({',
        ),
    })
    assert.deepEqual(result.violations, [])
  })

  it("fails the schema name spelled as a string", () => {
    // A string that spells the identifier is not the schema.
    const result = checkRouteConventions({
      files: [fixture("validation-envelope-missing.route.ts")],
      allowlist: [],
      read: (file) => read(file).replace("    ]),", '    ], "apiValidationErrorSchema"),'),
    })
    assert.equal(result.ok, false)
    assert.ok(rules(result).includes("validation-envelope"))
  })

  it("fails a member access that only ends in the schema name", () => {
    const result = checkRouteConventions({
      files: [fixture("validation-envelope-missing.route.ts")],
      allowlist: [],
      read: (file) => read(file).replace("    ]),", "    ], schemas.apiValidationErrorSchema),"),
    })
    assert.equal(result.ok, false)
    assert.ok(rules(result).includes("validation-envelope"))
  })

  it("fails a code list hoisted into a const, instead of going quiet", () => {
    // The refactor someone does for tidiness: the guard cannot read the codes,
    // so it reports that rather than passing a 422 it never checked.
    const result = checkRouteConventions({
      files: [fixture("validation-envelope-missing.route.ts")],
      allowlist: [],
      read: (file) =>
        read(file)
          .replace(
            "export const removeIdentifierRoute = createRoute({",
            "const codes = [AuthErrorCode.LAST_IDENTIFIER, AuthErrorCode.VALIDATION_ERROR] as const\nexport const removeIdentifierRoute = createRoute({",
          )
          .replace(
            "   422: jsonError(\"Refused: the last sign-in method\", [\n      AuthErrorCode.LAST_IDENTIFIER,\n      AuthErrorCode.VALIDATION_ERROR,\n    ]),",
            "   422: jsonError(\"Refused: the last sign-in method\", codes),",
          ),
    })
    assert.equal(result.ok, false)
    assert.ok(rules(result).includes("codes-literal"))
  })

  it("fails a spread of a hoisted code list too", () => {
    const result = checkRouteConventions({
      files: [fixture("validation-envelope-missing.route.ts")],
      allowlist: [],
      read: (file) =>
        read(file)
          .replace(
            "export const removeIdentifierRoute = createRoute({",
            "const codes = [AuthErrorCode.LAST_IDENTIFIER, AuthErrorCode.VALIDATION_ERROR] as const\nexport const removeIdentifierRoute = createRoute({",
          )
          .replace(
            "   422: jsonError(\"Refused: the last sign-in method\", [\n      AuthErrorCode.LAST_IDENTIFIER,\n      AuthErrorCode.VALIDATION_ERROR,\n    ]),",
            "   422: jsonError(\"Refused: the last sign-in method\", [...codes]),",
          ),
    })
    assert.equal(result.ok, false)
    assert.ok(rules(result).includes("codes-literal"))
  })

  it("fails a spread of the whole argument list", () => {
    // jsonError(...responseArgs) parses as one argument, so the pair cannot be
    // read at all: report it rather than skipping the check.
    const result = checkRouteConventions({
      files: [fixture("validation-envelope-missing.route.ts")],
      allowlist: [],
      read: (file) =>
        read(file)
          .replace(
            "export const removeIdentifierRoute = createRoute({",
            'const responseArgs = ["Refused", [AuthErrorCode.VALIDATION_ERROR]] as const\nexport const removeIdentifierRoute = createRoute({',
          )
          .replace(
            "   422: jsonError(\"Refused: the last sign-in method\", [\n      AuthErrorCode.LAST_IDENTIFIER,\n      AuthErrorCode.VALIDATION_ERROR,\n    ]),",
            "   422: jsonError(...responseArgs),",
          ),
    })
    assert.equal(result.ok, false)
    assert.ok(rules(result).includes("codes-literal"))
  })

  it("fails a code list whose element is a name, not a code", () => {
    const result = checkRouteConventions({
      files: [fixture("validation-envelope-missing.route.ts")],
      allowlist: [],
      read: (file) =>
        read(file)
          .replace(
            "export const removeIdentifierRoute = createRoute({",
            'const code = "VALIDATION_ERROR" as const\nexport const removeIdentifierRoute = createRoute({',
          )
          .replace(
            "      AuthErrorCode.VALIDATION_ERROR,\n    ]),",
            "      code,\n    ]),",
          ),
    })
    assert.equal(result.ok, false)
    assert.ok(rules(result).includes("codes-literal"))
  })

  it("accepts a named code list when the envelope is already there", () => {
    // Fail-closed is about calls that might be missing the envelope, not about
    // the shape of the codes on a call that already passes it.
    const result = checkRouteConventions({
      files: [fixture("validation-envelope-missing.route.ts")],
      allowlist: [],
      read: (file) =>
        read(file)
          .replace(
            "export const removeIdentifierRoute = createRoute({",
            "const codes = [AuthErrorCode.LAST_IDENTIFIER, AuthErrorCode.VALIDATION_ERROR] as const\nexport const removeIdentifierRoute = createRoute({",
          )
          .replace(
            "   422: jsonError(\"Refused: the last sign-in method\", [\n      AuthErrorCode.LAST_IDENTIFIER,\n      AuthErrorCode.VALIDATION_ERROR,\n    ]),",
            "   422: jsonError(\"Refused: the last sign-in method\", codes, apiValidationErrorSchema),",
          ),
    })
    assert.deepEqual(result.violations, [])
  })

  it("fails an escaped string that decodes to the validation code", () => {
    const result = checkRouteConventions({
      files: [fixture("validation-envelope-missing.route.ts")],
      allowlist: [],
      read: (file) =>
        read(file).replace(
          "      AuthErrorCode.VALIDATION_ERROR,\n    ]),",
          '      "VALIDATION_\\u0045RROR",\n    ]),',
        ),
    })
    assert.equal(result.ok, false)
    assert.ok(rules(result).includes("codes-literal"))
  })

  it("accepts a plain string code that contains the other quote character", () => {
    // "CAN'T_SIGN_IN" is a readable plain string, and excluding both quote
    // characters rejected it. On a 422, where the rule actually runs: a code
    // list of plain strings that declares no validation code is conforming.
    const result = checkRouteConventions({
      files: [fixture("validation-envelope-missing.route.ts")],
      allowlist: [],
      read: (file) =>
        read(file).replace(
          "      AuthErrorCode.LAST_IDENTIFIER,\n      AuthErrorCode.VALIDATION_ERROR,\n    ]),",
          '      "CAN\'T_SIGN_IN",\n    ]),',
        ),
    })
    assert.deepEqual(result.violations, [])
  })

  it("does not treat a longer code containing the words as the validation code", () => {
    // "AUTH.VALIDATION_ERROR" is a different code from VALIDATION_ERROR.
    const result = checkRouteConventions({
      files: [fixture("validation-envelope-missing.route.ts")],
      allowlist: [],
      read: (file) =>
        read(file).replace(
          "      AuthErrorCode.VALIDATION_ERROR,\n    ]),",
          '      "AUTH.VALIDATION_ERROR",\n    ]),',
        ),
    })
    assert.deepEqual(result.violations, [])
  })

  it("fails an explicit undefined in the envelope position", () => {
    // A third argument is not the same as the envelope: `undefined` leaves the
    // response with the domain envelope only.
    const result = checkRouteConventions({
      files: [fixture("validation-envelope-missing.route.ts")],
      allowlist: [],
      read: (file) => read(file).replace("    ]),", "    ], undefined),"),
    })
    assert.equal(result.ok, false)
    assert.ok(rules(result).includes("validation-envelope"))
  })

  it("fails a success schema in the envelope position", () => {
    const result = checkRouteConventions({
      files: [fixture("validation-envelope-missing.route.ts")],
      allowlist: [],
      read: (file) => read(file).replace("    ]),", "    ], RevokeSessionsResponse),"),
    })
    assert.equal(result.ok, false)
    assert.ok(rules(result).includes("validation-envelope"))
  })

  it("passes the real 422s that carry the envelope", () => {
    // The invariant this rule protects, on the tree rather than a fixture: every
    // route that can answer VALIDATION_ERROR on a 422 passes the envelope.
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
