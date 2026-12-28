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

/** The entries of the route's `responses: { ... }` map, at its top level. */
export function responseEntries(source) {
  const key = /\bresponses\s*:\s*\{/.exec(source)
  if (!key) return null
  const open = source.indexOf("{", key.index)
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

const HELPER = /^(jsonOk|jsonError)\s*\(/

/**
 * Structural rules: they read the responses map entry by entry, so a helper
 * call for one status cannot stand in for another status declared by hand,
 * and the global 500 spread has to be the last entry rather than present
 * somewhere in the file.
 */
function checkResponses(source) {
  const entries = responseEntries(source)
  if (!entries) {
    return [{ rule: "response-map", detail: "no responses: { ... } map found; the convention is declared per status" }]
  }
  const violations = []
  const trimmed = entries.map((e) => e.trim()).filter((e) => e.length > 0)
  trimmed.forEach((entry, index) => {
    if (entry.startsWith("...")) {
      const isLast = index === trimmed.length - 1
      if (!isLast) {
        violations.push({
          rule: "global-errors-last",
          detail: "...globalErrorResponses must be the last entry, after every declared status",
        })
      }
      if (!/^\.\.\.globalErrorResponses\b/.test(entry)) {
        violations.push({
          rule: "global-errors",
          detail: "500 is declared through ...globalErrorResponses, not another spread",
        })
      }
      return
    }
    const match = /^(["']?)([\w-]+)\1\s*:([\s\S]*)$/.exec(entry)
    if (!match) {
      violations.push({ rule: "response-entry", detail: `unparsed response entry: ${entry.slice(0, 40)}` })
      return
    }
    const status = match[2]
    if (!HELPER.test(match[3].trim())) {
      violations.push({
        rule: "response-entry",
        detail: `status ${status} is declared by hand; use jsonOk(description, schema) or jsonError(description, codes)`,
      })
    }
  })
  const hasSpread = trimmed.some((entry) => entry.startsWith("...globalErrorResponses"))
  if (!hasSpread) {
    violations.push({
      rule: "global-errors",
      detail: "500 is declared through ...globalErrorResponses, last, so it cannot be forgotten",
    })
  }
  return violations
}

const RULES = [
  {
    id: "inline-schema",
    why: "request/response schemas come from contracts; an inline z.object() hides a wire change inside a route file",
    test: (source) => /z\.object\s*\(/.test(source),
  },
  {
    id: "raw-request-id",
    why: "the request id comes from getRequestId(c); the raw header is unvalidated and disagrees with the log line",
    test: (source) => /x-request-id/i.test(source),
  },
  {
    id: "route-use",
    why: "per-route middleware is declared in middleware:, never app.use()/router.use() on a shared app",
    test: (source) => /^[ \t]*(app|router)\.use\s*\(/m.test(source),
  },
  {
    id: "request-id-helper",
    why: "a route that passes a request id takes it from getRequestId(c)",
    test: (source) => /requestId/.test(source) && !/getRequestId\(\s*c\s*\)/.test(source),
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
    const source = stripComments(read(file))
    for (const rule of RULES) {
      if (rule.test(source)) {
        violations.push({ rule: rule.id, file, detail: rule.why })
      }
    }
    for (const violation of checkResponses(source)) {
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
