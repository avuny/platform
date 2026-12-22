import { AA_TEXT_RATIO, CONTRAST_PAIRS } from "./roles.js";
import {
  parseSchemeVariables,
  parseSingleSchemeVariables,
  type ThemeScheme,
} from "./parity.js";

// Resolve the authored books shape: values derive from host vars,
// e.g. oklch(calc(var(--brand-l) - 0.03) var(--brand-c) var(--brand-h))
// and oklch(0.984 0.004 var(--neutral-h)). var() references resolve
// against the scheme's variables (fallbacks honoured, cycles fail
// loudly instead of silently defaulting), then calc() arithmetic
// over plain numbers (optional %/deg) is evaluated.
export function resolveValue(
  value: string,
  vars: Map<string, string>,
  seen: ReadonlySet<string> = new Set(),
): string {
  const substituted = value.replace(
    /var\(\s*--([a-z0-9-]+)\s*(?:,([^)]*))?\)/gi,
    (_match, name: string, fallback?: string) => {
      const key = name.toLowerCase();
      if (seen.has(key)) {
        throw new Error(`Cyclic var() reference in AA check: --${key}`);
      }
      const raw = vars.get(key) ?? fallback?.trim();
      if (raw === undefined) {
        throw new Error(`Unresolved var() in AA check: --${key}`);
      }
      return resolveValue(raw, vars, new Set([...seen, key]));
    },
  );
  return substituted.replace(/calc\(([^()]*)\)/gi, (_match, expr: string) =>
    String(evaluateCalc(expr)),
  );
}

function evaluateCalc(expr: string): number {
  const matched = expr.match(/[0-9]*\.?[0-9]+(?:%|deg)?|[+\-*/()]/gi);
  if (
    !matched ||
    matched.join("").replace(/\s/g, "") !== expr.replace(/\s/g, "")
  ) {
    throw new Error(`Unsupported calc() in AA check: calc(${expr})`);
  }
  const tokens: string[] = matched;
  let pos = 0;
  const peek = () => tokens[pos];
  function parseExpr(): number {
    let value = parseTerm();
    while (peek() === "+" || peek() === "-") {
      const op = tokens[pos++];
      const rhs = parseTerm();
      value = op === "+" ? value + rhs : value - rhs;
    }
    return value;
  }
  function parseTerm(): number {
    let value = parseFactor();
    while (peek() === "*" || peek() === "/") {
      const op = tokens[pos++];
      const rhs = parseFactor();
      value = op === "*" ? value * rhs : value / rhs;
    }
    return value;
  }
  function parseFactor(): number {
    const token = tokens[pos++];
    if (token === "(") {
      const value = parseExpr();
      if (tokens[pos++] !== ")") throw new Error(`Unbalanced calc(): ${expr}`);
      return value;
    }
    if (token === "-") return -parseFactor();
    if (token === "+") return parseFactor();
    const n = parseFloat(token);
    if (Number.isNaN(n)) throw new Error(`Unsupported calc() term: ${token}`);
    return token.endsWith("%") ? n / 100 : n;
  }
  const result = parseExpr();
  if (pos !== tokens.length) {
    throw new Error(`Unsupported calc() in AA check: calc(${expr})`);
  }
  return result;
}

// Colour parsing for AA proof: oklch() (the authored format in books
// and workout themes), rgb() and hex. Returns linear sRGB channels.
// Pass the scheme's variables to resolve var()/calc() derivations;
// without them only literal values parse, and a var() fails loudly.
export function parseColour(
  value: string,
  vars: Map<string, string> = new Map(),
): [number, number, number] {
  const v = resolveValue(value, vars).trim().toLowerCase();
  const oklch = v.match(
    /^oklch\(\s*(-?[0-9.]+%?)\s+(-?[0-9.]+)\s+(-?[0-9.]+)(?:deg)?\s*(?:\/[^)]*)?\)$/,
  );
  if (oklch) {
    const l = oklch[1].endsWith("%")
      ? parseFloat(oklch[1]) / 100
      : parseFloat(oklch[1]);
    const c = parseFloat(oklch[2]);
    const h = (parseFloat(oklch[3]) * Math.PI) / 180;
    const a = c * Math.cos(h);
    const b = c * Math.sin(h);
    const l_ = l + 0.3963377774 * a + 0.2158037573 * b;
    const m_ = l - 0.1055613458 * a - 0.0638541728 * b;
    const s_ = l - 0.0894841775 * a - 1.291485548 * b;
    const [lc, mc, sc] = [l_ ** 3, m_ ** 3, s_ ** 3];
    return [
      4.0767416621 * lc - 3.3077115913 * mc + 0.2309699292 * sc,
      -1.2684380046 * lc + 2.6097574011 * mc - 0.3413193965 * sc,
      -0.0041960863 * lc - 0.7034186147 * mc + 1.707614701 * sc,
    ];
  }
  const rgb = v.match(/^rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)/);
  if (rgb) {
    return [rgb[1], rgb[2], rgb[3]].map((n) => {
      const s = parseInt(n, 10) / 255;
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
  }
  const hex = v.match(/^#([0-9a-f]{6})$/);
  if (hex) {
    return [0, 2, 4].map((i) => {
      const s = parseInt(hex[1].slice(i, i + 2), 16) / 255;
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
  }
  throw new Error(`Unsupported colour value for AA check: ${value}`);
}

export function relativeLuminance(
  value: string,
  vars?: Map<string, string>,
): number {
  const [r, g, b] = parseColour(value, vars).map((c) =>
    Math.min(1, Math.max(0, c)),
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(
  foreground: string,
  background: string,
  vars?: Map<string, string>,
): number {
  const [hi, lo] = [
    relativeLuminance(foreground, vars),
    relativeLuminance(background, vars),
  ].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

export interface AaFailure {
  pair: readonly [string, string];
  ratio: number;
}

function checkAaVars(
  explicit: Map<string, string>,
  inherited: Map<string, string>,
): AaFailure[] {
  // Pair values must be authored in this scheme (a missing role fails
  // with ratio 0, never masked by the other scheme); host derivation
  // vars may be inherited from :root and overridden per scheme.
  const vars = new Map([...inherited, ...explicit]);
  const failures: AaFailure[] = [];
  for (const pair of CONTRAST_PAIRS) {
    const fg = explicit.get(pair[0]);
    const bg = explicit.get(pair[1]);
    if (!fg || !bg) {
      failures.push({ pair, ratio: 0 });
      continue;
    }
    const ratio = contrastRatio(fg, bg, vars);
    if (ratio < AA_TEXT_RATIO) failures.push({ pair, ratio });
  }
  return failures;
}

// AA proof for one scheme of an authored theme. Both schemes are
// checked separately; light is never derived from dark.
export function checkAa(
  css: string,
  scheme: ThemeScheme = "light",
): AaFailure[] {
  const explicit = parseSingleSchemeVariables(css, scheme);
  const inherited =
    scheme === "dark" && explicit !== parseSchemeVariables(css).dark
      ? explicit
      : parseSchemeVariables(css).light;
  return checkAaVars(explicit, inherited);
}

// One-file shape (the consuming-app global.css): pass the whole file.
// Legacy two-file shape: pass { light, dark } authored separately.
export function checkAaSchemes(
  theme: string | Record<ThemeScheme, string>,
): Record<ThemeScheme, AaFailure[]> {
  if (typeof theme === "string") {
    const schemes = parseSchemeVariables(theme);
    return {
      light: checkAaVars(schemes.light, schemes.light),
      dark: checkAaVars(schemes.dark, schemes.light),
    };
  }
  return {
    light: checkAa(theme.light, "light"),
    dark: checkAa(theme.dark, "dark"),
  };
}
