#!/usr/bin/env node
// Route-convention guard (route migration plan, section 4, PR-1; skill
// `.agents/skills/api-hono-routes/SKILL.md`). It enforces the parts of the
// checklist that can be read off a file, so a new route that ignores the rule
// fails CI instead of relying on a reviewer noticing.
//
// The allowlist is the visible debt: the routes that predate the rule. It is
// compared against the exact set below, so an entry can be removed but never
// added - "put it in the allowlist" is not a way to pass this guard.
import { existsSync, readFileSync, readdirSync } from "node:fs"
import { join, relative } from "node:path"

export const ALLOWLIST_PATH = "tests/route-conventions.allowlist.json"

/** The routes that predate the convention, by path. This list only shrinks. */
export const EXPECTED_DEBT = [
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

/**
 * Drop `//` and block comments, keeping string and template contents intact,
 * before any rule is applied. Without this a comment can satisfy a rule
 * (`// declared with jsonOk("...")`) or trip one (`// requestId is unset
 * here`), which would make the guard report on prose instead of code.
 */
export function stripComments(source) {
  let out = ""
  let quote = null
  let i = 0
  while (i < source.length) {
    const ch = source[i]
    const next = source[i + 1]
    if (quote) {
      if (ch === "\\") {
        out += ch + (next ?? "")
        i += 2
        continue
      }
      if (ch === quote) quote = null
      out += ch
      i += 1
      continue
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch
      out += ch
      i += 1
      continue
    }
    if (ch === "/" && next === "/") {
      while (i < source.length && source[i] !== "\n") i += 1
      continue
    }
    if (ch === "/" && next === "*") {
      i += 2
      while (i < source.length && !(source[i] === "*" && source[i + 1] === "/")) i += 1
      i += 2
      continue
    }
    out += ch
    i += 1
  }
  return out
}

/** The entries of one `{ ... }` object starting at `open`, at its top level. */
function entriesAt(source, open) {
  // Every bracket, not just braces: a comma inside jsonOk("a", schema) is
  // not an entry separator.
  const closers = { "{": "}", "(": ")", "[": "]" }
  const stack = []
  let quote = null
  let start = open + 1
  const entries = []
  for (let i = open; i < source.length; i += 1) {
    const ch = source[i]
    if (quote) {
      if (ch === "\\") i += 1
      else if (ch === quote) quote = null
      continue
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch
      continue
    }
    if (closers[ch]) {
      stack.push(closers[ch])
      continue
    }
    if (ch === "}" || ch === ")" || ch === "]") {
      stack.pop()
      if (stack.length === 0) {
        entries.push(source.slice(start, i))
        return entries
      }
      continue
    }
    if (ch === "," && stack.length === 1) {
      entries.push(source.slice(start, i))
      start = i + 1
    }
  }
  return null
}

/** The text between the parentheses of the call whose `(` is at `open`. */
function callArguments(source, open) {
  let depth = 0
  let quote = null
  for (let i = open; i < source.length; i += 1) {
    const ch = source[i]
    // Strings are skipped, not counted: a `)` inside a description
    // (`"Identifier removed :)"`) would otherwise end the call early and the
    // entry would parse as something it is not.
    if (quote) {
      if (ch === "\\") i += 1
      else if (ch === quote) quote = null
      continue
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch
      continue
    }
    if (ch === "(") depth += 1
    else if (ch === ")") {
      depth -= 1
      if (depth === 0) return source.slice(open + 1, i)
    }
  }
  return null
}

/** The `{ ... }` object text of a `createRoute(...)` call's first argument. */
function optionsObject(args) {
  const open = args.indexOf("{")
  if (open === -1) return null
  const entries = entriesAt(args, open)
  if (!entries) return null
  // entriesAt gives the top-level properties of that object; rebuild the object
  // text so a property's value can be parsed with the same bracket walk.
  return args.slice(open, args.lastIndexOf("}") + 1)
}

/** The top-level properties of an object literal, as `key` and value text. */
function topLevelProperties(objectText) {
  const entries = entriesAt(objectText, 0)
  if (!entries) return []
  const out = []
  for (const entry of entries) {
    const match = /^\s*(["']?)([\w-]+)\1\s*:([\s\S]*)$/.exec(entry)
    if (match) out.push({ key: match[2], value: match[3].trim() })
  }
  return out
}

/**
 * Which characters are inside a string or template literal, as a boolean per
 * index. Used to reject matches that only look like code because they sit
 * inside a description: a string containing `createRoute({})` must not add a
 * map, and a `responses:` inside a string must not be read as a property.
 */
function stringMask(source) {
  const mask = new Array(source.length).fill(false)
  let quote = null
  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i]
    if (quote) {
      mask[i] = true
      if (ch === "\\") {
        if (i + 1 < source.length) mask[i + 1] = true
        i += 1
        continue
      }
      if (ch === quote) quote = null
      continue
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch
      mask[i] = true
    }
  }
  return mask
}

/** The `(` of every `name(...)` call that is real code, in source order. */
function callOpenParens(source, name) {
  const mask = stringMask(source)
  const opens = []
  for (const match of source.matchAll(new RegExp(`\\b${name}\\s*\\(`, "g"))) {
    if (mask[match.index]) continue
    const open = source.indexOf("(", match.index)
    if (open !== -1) opens.push(open)
  }
  return opens
}

/**
 * The `responses` map of each `createRoute({...})` call, in file order.
 *
 * The map has to be a **direct property of the options object**, not the first
 * `responses:` that appears anywhere inside the call's arguments: a nested
 * `metadata: { responses: ... }` would otherwise be the thing validated while
 * the route's own map went unchecked. A call with no direct map yields `null`,
 * which the caller reports as a violation rather than papering over.
 */
export function createRouteResponses(source) {
  const maps = []
  for (const open of callOpenParens(source, "createRoute")) {
    const args = callArguments(source, open)
    if (args === null) continue
    const objectText = optionsObject(args)
    if (objectText === null) {
      maps.push(null)
      continue
    }
    const property = topLevelProperties(objectText).find((entry) => entry.key === "responses")
    if (!property || !property.value.startsWith("{")) {
      maps.push(null)
      continue
    }
    maps.push(entriesAt(property.value, 0))
  }
  return maps
}

/** The first `responses: { ... }` map anywhere in the file, for files without createRoute. */
function firstResponsesEntries(source) {
  const mask = stringMask(source)
  for (const match of source.matchAll(/\bresponses\s*:\s*\{/g)) {
    if (mask[match.index]) continue
    return entriesAt(source, source.indexOf("{", match.index))
  }
  return null
}

/**
 * The entries of the route's `responses: { ... }` map.
 *
 * It is read from inside the `createRoute(...)` call, not from the first
 * `responses:` in the file: an unrelated object with a valid-looking map
 * placed above the route is executable code, not a decoy string, and the guard
 * has to validate the map the route actually declares.
 */
export function responseEntries(source) {
  const maps = createRouteResponses(source)
  const first = maps.find((entries) => entries !== null)
  if (first) return first
  return firstResponsesEntries(source)
}

const HELPER = /^(jsonOk|jsonError)\s*\(/

/**
 * Structural rules: they read the responses map entry by entry, so a helper
 * call for one status cannot stand in for another status declared by hand,
 * and the global 500 spread has to be the last entry rather than present
 * somewhere in the file.
 */
function checkResponses(source) {
  // The source here has comments stripped and string literals intact: the
  // envelope rule has to see a code spelled `"VALIDATION_ERROR"`, and the
  // structural walkers below are quote-aware, so a string cannot add a map or
  // end a call early. Reading one source removes the offset assumption the
  // first version of this rule made.
  const maps = createRouteResponses(source)
  if (maps.length > 0) {
    // A createRoute with no direct responses map is a violation of its own: the
    // file-wide fallback below is only for files that declare no route at all,
    // because otherwise an unrelated object's map could stand in for it.
    return maps.flatMap((entries, index) => {
      const where = maps.length > 1 ? ` in createRoute call ${index + 1}` : ""
      if (entries === null) {
        return [
          {
            rule: "response-map",
            detail: `the createRoute call has no direct responses: { ... } property${where}`,
          },
        ]
      }
      return checkEntries(entries, where)
    })
  }
  const entries = firstResponsesEntries(source)
  if (!entries) {
    return [{ rule: "response-map", detail: "no responses: { ... } map found; the convention is declared per status" }]
  }
  return checkEntries(entries, "")
}

/** The argument list of a declared `jsonError(...)` call, read with strings intact. */
function errorCallArguments(value) {
  if (!/^\s*jsonError\s*\(/.test(value)) return null
  const open = value.indexOf("(")
  const args = open === -1 ? null : callArguments(value, open)
  if (args === null) return null
  return entriesAt("(" + args + ")", 0)
}

/**
 * A 422 that can answer VALIDATION_ERROR has to carry the validation envelope.
 *
 * The envelope is `jsonError`'s third argument (`apiValidationErrorSchema`):
 * the schema that gives the validation failure its field detail. A route that
 * declares the code without the envelope tells the client a validation error
 * is possible while the response has nowhere to put the fields, which is how a
 * 422 ends up answering with an empty body - the case the S3 routes were
 * reviewed for (#12, #394). The rule reads the entry with strings intact, so
 * `"VALIDATION_ERROR"` and `AuthErrorCode.VALIDATION_ERROR` are both seen, and
 * comments are already stripped, so a comment cannot satisfy it.
 */
function validationEnvelopeViolation(rawEntry, suffix) {
  const match = /^\s*(["']?)([\w-]+)\1\s*:([\s\S]*)$/.exec(rawEntry)
  if (!match) return null
  const args = errorCallArguments(match[3].trim())
  if (!args) return null
  const unreadable = (why) => ({
    rule: "codes-literal",
    detail: `status ${match[2]} ${why}, so the guard cannot read its code set; pass the code list as an array literal of AuthErrorCode members or plain strings, with the envelope if it can answer VALIDATION_ERROR${suffix}`,
  })
  // A spread over the whole argument list (`jsonError(...responseArgs)`) parses
  // as one argument, so the pair cannot be read at all. This comes before the
  // arity check on purpose: one argument here means "unreadable", not "no codes".
  if (args.some((argument) => argument.trim().startsWith("..."))) {
    return unreadable("spreads its arguments")
  }
  if (args.length < 2) return null
  // The envelope next: a call that already passes it satisfies the pairing
  // whatever shape its codes take, so there is nothing to report. Fail-closed
  // is about calls that might be missing it, not about the shape itself.
  if (args.length >= 3 && args[2].trim() === "apiValidationErrorSchema") return null
  // Fail closed: if the codes are not an array literal at the call site this
  // rule cannot read them, so it says so instead of staying quiet. Hoisting a
  // tuple into a `const` for tidiness would otherwise hide a 422 that declares
  // VALIDATION_ERROR without the envelope - a guard that goes silent on a
  // refactor is the same defect class as a test that cannot fail.
  if (!/^\s*\[/.test(args[1])) return unreadable("declares its error codes through a name")
  const elements = entriesAt(args[1].trim(), 0)
  if (elements === null) return unreadable("has an unparsable code list")
  let declaresValidation = false
  for (const element of elements) {
    const code = element.trim()
    if (code.length === 0) continue
    // A spread hides part of the set; an escaped string decodes to a code the
    // source text does not show; a bare name or an expression is not a code.
    // The closing delimiter has to match the opening one, so an apostrophe in a
    // double-quoted code (`"CAN'T_SIGN_IN"`) stays a readable plain string.
    const plain = /^(["'])(?:(?!\1)[^\\])*\1$/.exec(code)
    const member = /^[A-Za-z_$][\w$]*\.([A-Za-z_$][\w$]*)$/.exec(code)
    if (!plain && !member) return unreadable("has a code list the guard cannot read element by element")
    // Compare the code itself, not a word inside it: `"AUTH.VALIDATION_ERROR"`
    // is a different code from `VALIDATION_ERROR`.
    const value = plain ? code.slice(1, -1) : member[1]
    if (value === "VALIDATION_ERROR") declaresValidation = true
  }
  if (!declaresValidation) return null
  // The third argument has to BE the envelope schema: `undefined`, a success
  // schema, a string that merely spells the name, and a member access on
  // something else all leave the route answering a validation code without the
  // field detail, which is the defect this guards. Exact match, not a search.
  if (args.length >= 3 && args[2].trim() === "apiValidationErrorSchema") return null
  return {
    rule: "validation-envelope",
    detail: `status 422 declares VALIDATION_ERROR without the validation envelope; pass apiValidationErrorSchema as jsonError's third argument${suffix}`,
  }
}

/** Every status entry of one responses map, and the global spread last. */
function checkEntries(entries, where) {
  const suffix = where ?? ""
  const violations = []
  const trimmed = entries.map((e) => e.trim()).filter((e) => e.length > 0)
  trimmed.forEach((entry, index) => {
    if (entry.startsWith("...")) {
      const isLast = index === trimmed.length - 1
      if (!isLast) {
        violations.push({
          rule: "global-errors-last",
          detail: `...globalErrorResponses must be the last entry, after every declared status${suffix}`,
        })
      }
      if (!/^\.\.\.globalErrorResponses\b/.test(entry)) {
        violations.push({
          rule: "global-errors",
          detail: `500 is declared through ...globalErrorResponses, not another spread${suffix}`,
        })
      }
      return
    }
    const match = /^(["']?)([\w-]+)\1\s*:([\s\S]*)$/.exec(entry)
    if (!match) {
      violations.push({ rule: "response-entry", detail: `unparsed response entry: ${entry.slice(0, 40)}${suffix}` })
      return
    }
    const status = match[2]
    if (status === "422") {
      const envelope = validationEnvelopeViolation(entry, suffix)
      if (envelope) violations.push(envelope)
    }
    if (!HELPER.test(match[3].trim())) {
      violations.push({
        rule: "response-entry",
        detail: `status ${status} is declared by hand; use jsonOk(description, schema) or jsonError(description, codes)${suffix}`,
      })
    }
  })
  const hasSpread = trimmed.some((entry) => entry.startsWith("...globalErrorResponses"))
  if (!hasSpread) {
    violations.push({
      rule: "global-errors",
      detail: `500 is declared through ...globalErrorResponses, last, so it cannot be forgotten${suffix}`,
    })
  }
  return violations
}

/**
 * Blank the contents of every string and template literal, keeping the quote
 * characters and everything around them. `stripComments` leaves strings
 * intact on purpose - a header name only appears inside one - so a rule that
 * searches the whole source can be satisfied by a decoy string, or can find a
 * fake `responses: { ... }` in a string before the real map. Rules that care
 * about a literal (the request-id header name) read `strings` instead of the
 * blanked source.
 */
export function stripStrings(source) {
  const strings = []
  let out = ""
  let quote = null
  let current = ""
  let i = 0
  while (i < source.length) {
    const ch = source[i]
    const next = source[i + 1]
    if (quote) {
      if (ch === "\\") {
        current += next ?? ""
        out += " "
        i += 2
        continue
      }
      if (ch === quote) {
        quote = null
        strings.push(current)
        current = ""
        out += ch
        i += 1
        continue
      }
      current += ch
      out += " "
      i += 1
      continue
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch
      out += ch
      i += 1
      continue
    }
    out += ch
    i += 1
  }
  return { code: out, strings }
}

/**
 * Names in this file that are known to hold the effective request id, and
 * names known to hold something read off the request. The request-id rule
 * needs both: a helper call somewhere in the file is not the same as the value
 * that reaches a `requestId` field.
 */
export function requestIdSources(code) {
  const safe = new Set()
  const derived = new Set()
  for (const match of code.matchAll(/(?:const|let|var)\s+([\w$]+)\s*=\s*getRequestId\(\s*c\s*\)/g)) {
    safe.add(match[1])
  }
  for (const match of code.matchAll(/(?:const|let|var)?\s*([\w$]+)\s*=\s*[^=\n]*\breq\.[a-zA-Z]+\s*\(/g)) {
    derived.add(match[1])
  }
  for (const match of code.matchAll(/(?:const|let|var)?\s*([\w$]+)\s*\??[+*/%&|-]?=\s*[^=\n]*\breq\.[a-zA-Z]+\s*\(/g)) {
    derived.add(match[1])
  }
  // A name is only safe while every assignment to it is the helper call. Every
  // assignment form counts: plain `=`, compound `+= -= *= /= %= ??= ||= &&=`,
  // destructuring, and a for-of/for-in binding. The first version of this rule
  // counted only plain `=`, and a reviewer took it apart with `??=`.
  for (const name of [...safe]) {
    const escaped = name.replace(/[$]/g, "\\$&")
    const forms = [
      new RegExp(`\\b${escaped}\\s*(?:\\?\\?|\\|\\||&&|[+*/%&-])?=(?!=)`, "g"),
      new RegExp(`\\[[^\\]]*\\b${escaped}\\b[^\\]]*\\]\\s*=(?!=)`, "g"),
      new RegExp(`\\{[^}]*\\b${escaped}\\b[^}]*\\}\\s*=(?!=)`, "g"),
      new RegExp(`\\bfor\\s*\\(\\s*(?:const|let|var)?\\s*${escaped}\\s+(?:of|in)\\b`, "g"),
    ]
    const helperAssignments =
      code.match(new RegExp(`\\b${escaped}\\s*=\\s*getRequestId\\(\\s*c\\s*\\)`, "g"))?.length ?? 0
    const totalAssignments = forms.reduce((sum, form) => sum + (code.match(form)?.length ?? 0), 0)
    if (totalAssignments > helperAssignments) {
      safe.delete(name)
      derived.add(name)
    }
  }
  return { safe, derived }
}

/**
 * Every `requestId` sink in the file, with the expression handed to it.
 * A sink is `requestId: <expr>` (object property) or `requestId,`/`requestId)`
 * as a shorthand argument. Values are trimmed of trailing punctuation.
 */
export function requestIdSinks(code, withStrings = code) {
  const sinks = []
  for (const match of code.matchAll(/\brequestId\s*:\s*([^,}\n]+)/g)) {
    sinks.push(match[1].trim())
  }
  for (const match of code.matchAll(/\brequestId\s*[,)]/g)) {
    sinks.push("requestId")
  }
  // A property assigned after the fact, in any assignment form and either
  // notation: `o.requestId = <expr>`, `o.requestId ??= <expr>`, and
  // `o["requestId"] = <expr>`. A fallback assignment to a property is what an
  // author writes without reading the rule, so it is a sink like any other.
  for (const match of withStrings.matchAll(/(?:\.[ \t]*requestId|\[\s*["']requestId["']\s*\])\s*(?:\?\?|\|\||&&|[+*/%&-])?=\s*([^;\n]+)/g)) {
    sinks.push(match[1].trim())
  }
  return sinks
}

/**
 * Names bound to a string literal starting with "/", so `.use(path, ...)` with a
 * `const` path is still per-route middleware on a shared instance.
 */
export function pathLocalNames(code) {
  const names = new Set()
  for (const match of code.matchAll(/\b(?:const|let|var)\s+([\w$]+)\s*=\s*["'`]\/[^"'`]*["'`]/g)) {
    names.add(match[1])
  }
  return names
}

/**
 * Local names bound to `@avuny/zod` in this file, so an alias is not a hole.
 * `lookup(specifier)` reads a local module when the caller can resolve one: an
 * author who imports a schema from a barrel that re-exports `@avuny/zod` writes
 * exactly the code an author who imports it directly writes, and the barrel is
 * ordinary project layout rather than an evasion.
 */
export function zodLocalNames(code, lookup) {
  const names = new Set(["z"])
  for (const match of code.matchAll(/import\s+\{([^}]*)\}\s+from\s+["']@avuny\/zod["']/g)) {
    for (const part of match[1].split(",")) {
      const name = part.trim().split(/\s+as\s+/).pop()?.trim()
      if (name) names.add(name)
    }
  }
  for (const match of code.matchAll(/import\s+\*\s+as\s+([\w$]+)\s+from\s+["']@avuny\/zod["']/g)) {
    names.add(match[1])
  }
  for (const match of code.matchAll(/import\s+\{([^}]*)\}\s+from\s+["'](\.[^"']+)["']/g)) {
    const barrel = lookup?.(match[2])
    if (!barrel) continue
    if (!/export\s*(?:\*|\{[^}]*\})\s*from\s*["']@avuny\/zod["']/.test(barrel)) continue
    for (const part of match[1].split(",")) {
      const name = part.trim().split(/\s+as\s+/).pop()?.trim()
      if (name) names.add(name)
    }
  }
  return names
}

const RULES = [
  {
    id: "inline-schema",
    why: "request/response schemas come from contracts; an inline z.object() hides a wire change inside a route file",
    // Aliases count: any local name bound to @avuny/zod, not just `z`.
    test: (code, strings, ctx) =>
      [...ctx.zodNames].some((name) =>
        new RegExp(`\\b${name.replace(/[$]/g, "\\$&")}\\.object\\s*\\(`).test(code),
      ),
  },
  {
    id: "raw-request-id",
    why: "the request id comes from getRequestId(c); the raw header is unvalidated and disagrees with the log line",
    // The header name only ever appears inside a string literal, so this rule
    // reads the literals rather than the blanked source. A false positive
    // here is the safe direction; a decoy cannot hide a real read.
    test: (code, strings) => strings.some((literal) => /x-request-id/i.test(literal)),
  },
  {
    id: "route-use",
    why: "per-route middleware is declared in middleware:, never app.use()/router.use() on a shared app",
    // The receiver does not have to be named app/router: any `.use("/path", ...)`
    // is per-route middleware on a shared instance, whatever the variable is.
    test: (code, strings, ctx) =>
      /^[ \t]*(app|router)\.use\s*\(/m.test(code) ||
      /\.use\(\s*["'`]\//.test(ctx.withStrings) ||
      // `const path = "/auth/x"; shared.use(path, ...)` is the same mount with
      // the path in a name, which an author writes without thinking about it.
      [...(ctx.pathNames ?? [])].some((name) =>
        new RegExp(`\\.use\\(\\s*${name.replace(/[$]/g, "\\$&")}\\s*[,)]`).test(code),
      ),
  },
  {
    id: "request-id-helper",
    why: "a route that passes a request id takes it from getRequestId(c)",
    // The helper call has to be the value itself, not a call elsewhere in the
    // file: `requestId: getRequestId(c)` or `const requestId = getRequestId(c)`.
    // A requestId that comes out of the request is a violation on its own.
    // The value that reaches each `requestId` sink has to be the helper call
    // or a name bound to it. A helper call elsewhere in the file is not
    // enough: `const requestId = getRequestId(c)` plus
    // `audit({ requestId: supplied })`, where supplied came out of the
    // request, must fail.
    test: (code, strings, ctx) => {
      if (/c\.req\.[a-zA-Z]+\(\s*["']requestId["']/.test(code)) return true
      const { safe, derived } = requestIdSources(code)
      // Property sinks read the comment-stripped source with strings intact,
      // because the bracket form `o["requestId"]` has its key inside a string.
      const sinks = requestIdSinks(code, ctx.withStrings)
      const isSafeValue = (value) => {
        // The sink must carry the helper call itself or a bare name bound to
        // it. A composite expression is reported: `requestId ?? supplied`,
        // `supplied || requestId`, a ternary or a wrapping call can all put a
        // request-derived value in the field while a safe name sits beside it.
        const bare = value.replace(/[!\s]+$/, "").replace(/\s+as\s+[\w$.<>[\]]+$/, "")
        if (/^getRequestId\(\s*c\s*\)$/.test(bare)) return true
        if (!/^[\w$]+$/.test(bare)) return false
        if (derived.has(bare)) return false
        return safe.has(bare)
      }
      if (sinks.length === 0) {
        return (
          /requestId/.test(code) &&
          !/(?:const|let|var)\s+requestId\s*=\s*getRequestId\(\s*c\s*\)/.test(code)
        )
      }
      return sinks.some((value) => !isSafeValue(value))
    },
  },
]

/** Every `*.route.ts` under a package or product source tree, as a root-relative path. */
export function discoverRouteFiles(root) {
  const files = []
  const walk = (dir) => {
    if (!existsSync(dir)) return
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name)
      if (entry.isDirectory()) {
        if (entry.name === "node_modules" || entry.name === "dist") continue
        walk(path)
      } else if (entry.name.endsWith(".route.ts")) {
        files.push(relative(root, path).split("\\").join("/"))
      }
    }
  }
  for (const group of ["packages", "products"]) {
    const groupDir = join(root, group)
    if (!existsSync(groupDir)) continue
    for (const name of readdirSync(groupDir, { withFileTypes: true })) {
      if (!name.isDirectory()) continue
      const base = join(groupDir, name.name)
      if (group === "packages") {
        walk(join(base, "src"))
      } else {
        for (const inner of readdirSync(base, { withFileTypes: true })) {
          if (inner.isDirectory()) walk(join(base, inner.name, "src"))
        }
      }
    }
  }
  return files.sort()
}

/**
 * Check a set of route files against the checklist.
 * `read` is injectable so a test can drive fixture content without a tree.
 */
export function checkRouteConventions({
  files,
  allowlist,
  expectedDebt = EXPECTED_DEBT,
  read,
}) {
  const violations = []
  const debt = []
  const normalized = files.map((f) => f.split("\\").join("/"))

  for (const entry of allowlist) {
    if (!normalized.includes(entry)) {
      violations.push({
        rule: "stale-allowlist",
        file: entry,
        detail: "allowlisted route no longer exists; remove the entry",
      })
    }
    if (!expectedDebt.includes(entry)) {
      violations.push({
        rule: "allowlist-grew",
        file: entry,
        detail: "this path is not pre-convention debt; fix it instead of allowlisting it",
      })
    }
  }

  for (const file of normalized) {
    if (allowlist.includes(file)) {
      debt.push(file)
      continue
    }
    const { code, strings } = stripStrings(stripComments(read(file)))
    const withStrings = stripComments(read(file))
    const dir = file.includes("/") ? file.slice(0, file.lastIndexOf("/")) : ""
    const lookup = (specifier) => {
      // A TypeScript ESM import names `.js` for a `.ts` file, so both spellings
      // are tried, along with the directory-index form.
      const tsSpelling = specifier.replace(/\.js$/, ".ts")
      for (const candidate of [specifier, tsSpelling, `${specifier}.ts`, `${specifier}/index.ts`]) {
        const path = dir ? `${dir}/${candidate}` : candidate
        try {
          return read(path)
        } catch {
          continue
        }
      }
      return null
    }
    const ctx = {
      zodNames: zodLocalNames(withStrings, lookup),
      pathNames: pathLocalNames(withStrings),
      withStrings,
    }
    for (const rule of RULES) {
      if (rule.test(code, strings, ctx)) {
        violations.push({ rule: rule.id, file, detail: rule.why })
      }
    }
    for (const violation of checkResponses(withStrings)) {
      violations.push({ ...violation, file })
    }
  }

  return { ok: violations.length === 0, violations, debt }
}

const isMain = process.argv[1]?.endsWith("route-conventions.mjs")
if (isMain) {
  const root = process.cwd()
  const allowlist = JSON.parse(readFileSync(join(root, ALLOWLIST_PATH), "utf8"))
  const files = discoverRouteFiles(root)
  const check = checkRouteConventions({
    files,
    allowlist,
    read: (file) => readFileSync(join(root, file), "utf8"),
  })
  for (const file of check.debt) console.log(`allowlisted-debt: ${file}`)
  for (const v of check.violations) {
    console.error(`::error::route-convention ${v.rule}: ${v.file} - ${v.detail}`)
  }
  if (!check.ok) process.exit(1)
  console.log(
    `route-convention guard: ${files.length} route files, ` +
      `${check.debt.length} allowlisted debt, 0 violations`,
  )
}
