import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Issue #301 (parent #65, delta-262 slice): the Storybook board is
 * the first host of @avuny/mobile-ui and carries the platform board
 * palette in .storybook/board.css (@variant light/dark,
 * --color-<role>). Scope, narrowed per 005 record 6528589743 and
 * coordinator delta 267: this guard covers only the 9 guarded
 * *-foreground token pairs below; each must clear WCAG AA (4.5:1)
 * in both schemes, read from the real board values so a palette
 * move cannot drift past. It does NOT cover component usage pairs
 * that bypass the foreground tokens: button link `text-primary`
 * (button.tsx) and destructive `text-white` on `bg-destructive`
 * (button.tsx, badge.tsx) fail AA in dark today and are tracked
 * in follow-up issue #306 — no "every text pair" claim is made. Mirrors the web-ui guard
 * (packages/web-ui/src/styles/board-contrast.test.ts, issue #35)
 * for the roles the mobile components use; success/warning/info
 * and sidebar roles have no mobile token yet, and the completeness
 * check below turns red if a foreground role lands unguarded.
 * Web-rendered board proof only — no native-capture claim (#65
 * native leg stays gated on decision 17).
 */
const css = readFileSync(
  join(__dirname, "..", "..", ".storybook", "board.css"),
  "utf8",
);

function variantBlock(variant: "light" | "dark"): string {
  const anchored = new RegExp(`@variant ${variant}\\s*\\{`);
  const found = css.match(anchored);
  if (!found || found.index === undefined)
    throw new Error(`missing @variant ${variant} block in board.css`);
  const open = css.indexOf("{", found.index);
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    if (css[i] === "{") depth++;
    else if (css[i] === "}") {
      depth--;
      if (depth === 0) return css.slice(open + 1, i);
    }
  }
  throw new Error(`unterminated @variant ${variant} block`);
}

interface Oklch {
  l: number;
  c: number;
  h: number;
}

function tokenColor(source: string, name: string): Oklch {
  const match = source.match(new RegExp(`--color-${name}:\\s*([^;]+);`));
  if (!match) throw new Error(`missing --color-${name}`);
  const value = match[1]!.trim();
  const inner = value.match(/^oklch\(([0-9.]+) ([0-9.]+) ([0-9.]+)\)$/);
  if (!inner) throw new Error(`--color-${name} is not literal oklch: ${value}`);
  return { l: Number(inner[1]), c: Number(inner[2]), h: Number(inner[3]) };
}

/** oklch -> linear sRGB -> WCAG relative luminance (carried maths). */
function luminance({ l, c, h }: Oklch): number {
  const rad = (h * Math.PI) / 180;
  const a = c * Math.cos(rad);
  const b = c * Math.sin(rad);
  const lp = l + 0.3963377774 * a + 0.2158037573 * b;
  const mp = l - 0.1055613458 * a - 0.0638541728 * b;
  const sp = l - 0.0894841775 * a - 1.291485548 * b;
  const l3 = lp ** 3;
  const m3 = mp ** 3;
  const s3 = sp ** 3;
  const clamp = (n: number) => Math.min(1, Math.max(0, n));
  const r = clamp(4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3);
  const g = clamp(-1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3);
  const bl = clamp(-0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3);
  return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
}

function contrast(one: Oklch, two: Oklch): number {
  const a = luminance(one);
  const b = luminance(two);
  const [hi, lo] = a > b ? [a, b] : [b, a];
  return (hi + 0.05) / (lo + 0.05);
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
];

describe("mobile-ui board host palette AA (issue #301)", () => {
  it.each([
    ["light", variantBlock("light")],
    ["dark", variantBlock("dark")],
  ])("every guarded foreground token pair clears 4.5:1 in %s", (_mode, source) => {
    for (const [fg, bg] of PAIRS) {
      const ratio = contrast(tokenColor(source, fg), tokenColor(source, bg));
      expect(ratio, `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each([
    ["light", variantBlock("light")],
    ["dark", variantBlock("dark")],
  ])("every foreground role is guarded in %s", (_mode, source) => {
    const onDisk = [...source.matchAll(/--color-([a-z-]*foreground):/g)]
      .map((m) => m[1]!)
      .sort();
    const guarded = [...new Set(PAIRS.map(([fg]) => fg))].sort();
    expect(onDisk).toEqual(guarded);
  });
});
