import { AA_TEXT_RATIO, CONTRAST_PAIRS } from "./roles.js";
import { parseCssVariables } from "./parity.js";

// Colour parsing for AA proof: oklch() (the authored format in books
// and workout themes), rgb() and hex. Returns linear sRGB channels.
export function parseColour(value: string): [number, number, number] {
  const v = value.trim().toLowerCase();
  const oklch = v.match(
    /^oklch\(\s*([0-9.]+%?)(?:\s+([0-9.]+))?(?:\s+([0-9.]+)(?:deg)?)?/,
  );
  if (oklch) {
    const l = oklch[1].endsWith("%")
      ? parseFloat(oklch[1]) / 100
      : parseFloat(oklch[1]);
    const c = oklch[2] ? parseFloat(oklch[2]) : 0;
    const h = ((oklch[3] ? parseFloat(oklch[3]) : 0) * Math.PI) / 180;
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

export function relativeLuminance(value: string): number {
  const [r, g, b] = parseColour(value).map((c) =>
    Math.min(1, Math.max(0, c)),
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(foreground: string, background: string): number {
  const [hi, lo] = [
    relativeLuminance(foreground),
    relativeLuminance(background),
  ].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

export interface AaFailure {
  pair: readonly [string, string];
  ratio: number;
}

// AA proof for one scheme's authored values. Both schemes are checked
// separately by callers; light is never derived from dark.
export function checkAa(css: string): AaFailure[] {
  const vars = parseCssVariables(css);
  const failures: AaFailure[] = [];
  for (const pair of CONTRAST_PAIRS) {
    const fg = vars.get(pair[0]);
    const bg = vars.get(pair[1]);
    if (!fg || !bg) {
      failures.push({ pair, ratio: 0 });
      continue;
    }
    const ratio = contrastRatio(fg, bg);
    if (ratio < AA_TEXT_RATIO) failures.push({ pair, ratio });
  }
  return failures;
}

export function checkAaSchemes(schemes: {
  light: string;
  dark: string;
}): Record<"light" | "dark", AaFailure[]> {
  return { light: checkAa(schemes.light), dark: checkAa(schemes.dark) };
}
