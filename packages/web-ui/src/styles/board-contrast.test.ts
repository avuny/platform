import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

/**
 * Issue #35: the Storybook board is the first host of @avuny/web-ui and
 * carries the books palette verbatim in .storybook/board.css. Every
 * text-bearing role pair must clear WCAG AA (4.5:1) in both schemes,
 * read from the real board values so a palette move cannot drift past.
 * Primary-hover and destructive pairs have their own carried tests.
 */
const css = readFileSync(
  join(process.cwd(), ".storybook", "board.css"),
  "utf8"
)

function block(selector: string): string {
  const anchored = new RegExp(
    `(?:^|\\n)${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{`,
    "m"
  )
  const found = css.match(anchored)
  if (!found || found.index === undefined)
    throw new Error(`missing ${selector} block in board.css`)
  const open = css.indexOf("{", found.index)
  let depth = 0
  for (let i = open; i < css.length; i++) {
    if (css[i] === "{") depth++
    else if (css[i] === "}") {
      depth--
      if (depth === 0) return css.slice(open + 1, i)
    }
  }
  throw new Error(`unterminated ${selector} block`)
}

const rootBlock = block(":root")
const darkBlock = block(".dark")

interface Oklch {
  l: number
  c: number
  h: number
}

/** Resolve one channel: number, var(--brand-*|--neutral-h), calc(var() +/-|* n). */
function channel(expr: string, vars: Map<string, number>): number {
  const e = expr.trim()
  if (/^[0-9.]+$/.test(e)) return Number(e)
  const varMatch = e.match(/^var\(--([a-z-]+)\)$/)
  if (varMatch) {
    const value = vars.get(varMatch[1]!)
    if (value === undefined) throw new Error(`unknown var --${varMatch[1]}`)
    return value
  }
  const calc = e.match(
    /^calc\(var\(--([a-z-]+)\)\s*([+\-*])\s*([0-9.]+)\)$/
  )
  if (calc) {
    const base = vars.get(calc[1]!)
    if (base === undefined) throw new Error(`unknown var --${calc[1]}`)
    const n = Number(calc[3])
    return calc[2] === "+" ? base + n : calc[2] === "-" ? base - n : base * n
  }
  throw new Error(`unsupported channel: ${expr}`)
}

function varsOf(source: string, fallback?: Map<string, number>) {
  const vars = new Map(fallback)
  for (const name of ["brand-l", "brand-c", "brand-h"]) {
    const match = source.match(new RegExp(`--${name}:\\s*([0-9.]+);`))
    if (match) vars.set(name, Number(match[1]))
  }
  // --neutral-h: var(--brand-h) in the books palette.
  if (/--neutral-h:\s*var\(--brand-h\);/.test(source))
    vars.set("neutral-h", vars.get("brand-h")!)
  return vars
}

function tokenColor(
  source: string,
  vars: Map<string, number>,
  name: string
): Oklch {
  const match = source.match(new RegExp(`--${name}:\\s*([^;]+);`))
  if (!match) throw new Error(`missing --${name}`)
  const value = match[1]!.trim()
  const inner = value.match(/^oklch\((.+)\)$/s)
  if (!inner) throw new Error(`--${name} is not oklch: ${value}`)
  // Split channels on top-level whitespace (calc(...) contains spaces).
  const parts: string[] = []
  let depth = 0
  let current = ""
  for (const ch of inner[1]!.trim()) {
    if (ch === "(") depth++
    if (ch === ")") depth--
    if (/\s/.test(ch) && depth === 0) {
      if (current) parts.push(current)
      current = ""
    } else current += ch
  }
  if (current) parts.push(current)
  if (parts.length !== 3)
    throw new Error(`--${name} channels: ${parts.join("|")}`)
  return {
    l: channel(parts[0]!, vars),
    c: channel(parts[1]!, vars),
    h: channel(parts[2]!, vars),
  }
}

/** oklch -> linear sRGB -> WCAG relative luminance (carried maths). */
function luminance({ l, c, h }: Oklch): number {
  const rad = (h * Math.PI) / 180
  const a = c * Math.cos(rad)
  const b = c * Math.sin(rad)
  const lp = l + 0.3963377774 * a + 0.2158037573 * b
  const mp = l - 0.1055613458 * a - 0.0638541728 * b
  const sp = l - 0.0894841775 * a - 1.291485548 * b
  const l3 = lp ** 3
  const m3 = mp ** 3
  const s3 = sp ** 3
  const clamp = (n: number) => Math.min(1, Math.max(0, n))
  const r = clamp(4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3)
  const g = clamp(-1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3)
  const bl = clamp(-0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3)
  return 0.2126 * r + 0.7152 * g + 0.0722 * bl
}

function contrast(one: Oklch, two: Oklch): number {
  const a = luminance(one)
  const b = luminance(two)
  const [hi, lo] = a > b ? [a, b] : [b, a]
  return (hi + 0.05) / (lo + 0.05)
}

const PAIRS: Array<[string, string]> = [
  ["foreground", "background"],
  ["card-foreground", "card"],
  ["popover-foreground", "popover"],
  ["secondary-foreground", "secondary"],
  ["muted-foreground", "muted"],
  ["muted-foreground", "background"],
  ["accent-foreground", "accent"],
  ["primary-foreground", "primary"],
  ["destructive-foreground", "destructive"],
  ["success-foreground", "success"],
  ["warning-foreground", "warning"],
  ["info-foreground", "info"],
  ["sidebar-foreground", "sidebar"],
  ["sidebar-accent-foreground", "sidebar-accent"],
  ["sidebar-primary-foreground", "sidebar-primary"],
]

describe("board host palette AA (issue #35)", () => {
  it.each([
    ["light", rootBlock, varsOf(rootBlock)],
    ["dark", darkBlock, varsOf(darkBlock, varsOf(rootBlock))],
  ])("every text pair clears 4.5:1 in %s", (_mode, source, vars) => {
    for (const [fg, bg] of PAIRS) {
      const ratio = contrast(
        tokenColor(source, vars, fg),
        tokenColor(source, vars, bg)
      )
      expect(ratio, `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5)
    }
  })
})
