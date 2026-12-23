import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  COLOR_ROLES,
  checkAaSchemes,
  checkGeneratedDrift,
  checkSchemeParity,
  contrastRatio,
  localeDir,
  renderThemeCss,
} from "./index.js";

// Authored-value fixtures (test only; the package ships no values).
// Light: pale surfaces, dark text. Dark: deep surfaces, pale text.
// Both authored, neither an inversion of the other.
function themeCss(surface: string, text: string): string {
  const lines = COLOR_ROLES.map((role) => {
    const isText =
      role === "foreground" ||
      role === "destructive-text" ||
      role.endsWith("-foreground");
    return `  --${role}: ${isText ? text : surface};`;
  });
  return `:root {\n${lines.join("\n")}\n}`;
}
const light = themeCss("oklch(0.97 0.01 90)", "oklch(0.22 0.02 90)");
const dark = themeCss("oklch(0.2 0.02 90)", "oklch(0.95 0.01 90)");

describe("role contract parity", () => {
  it("passes when both schemes declare every role", () => {
    const result = checkSchemeParity({ light, dark });
    expect(result.light).toEqual({ missing: [], extra: [] });
    expect(result.dark).toEqual({ missing: [], extra: [] });
  });
  it("fails when a scheme misses a role", () => {
    const broken = light.replace(/--ring:[^;]+;/, "");
    expect(checkSchemeParity({ light: broken, dark }).light.missing).toEqual([
      "ring",
    ]);
  });
  it("fails on unknown roles, allows host radius/brand/font vars", () => {
    const extra = `${light}\n:root { --mystery: oklch(0.5 0 0); --radius: 0.5rem; --brand-l: 0.6; --font-app: sans-serif; }`;
    expect(checkSchemeParity({ light: extra, dark }).light.extra).toEqual([
      "mystery",
    ]);
  });
});

describe("generated drift", () => {
  it("rendered mapping covers every role and drift is detected", () => {
    const rendered = renderThemeCss();
    for (const role of COLOR_ROLES) {
      expect(rendered).toContain(`--color-${role}: var(--${role});`);
    }
    expect(checkGeneratedDrift(rendered)).toBe(true);
    expect(checkGeneratedDrift(rendered.replace("ring", "rings"))).toBe(false);
  });
});

describe("AA contrast proof", () => {
  it("black on white is 21:1", () => {
    expect(contrastRatio("oklch(0 0 0)", "oklch(1 0 0)")).toBeCloseTo(21, 0);
  });
  it("authored light and dark fixtures pass AA on every pair", () => {
    expect(checkAaSchemes({ light, dark })).toEqual({ light: [], dark: [] });
  });
  it("low-contrast pair fails AA in the scheme that authored it", () => {
    const washed = light.replace(
      /--muted-foreground:[^;]+;/,
      "--muted-foreground: oklch(0.9 0.01 90);",
    );
    const failures = checkAaSchemes({ light: washed, dark });
    expect(failures.dark).toEqual([]);
    expect(failures.light.map((f) => f.pair)).toEqual([
      ["muted-foreground", "muted"],
    ]);
    expect(failures.light[0].ratio).toBeLessThan(4.5);
  });
});

describe("storybook fixtures", () => {
  it("arabic is rtl, english is ltr", () => {
    expect(localeDir("ar")).toBe("rtl");
    expect(localeDir("en")).toBe("ltr");
  });
});

// The authored shape a consuming app actually ships (books
// globals.css): brand-derived oklch(calc(var(--brand-l) - ...) ...)
// values, neutral-hue surfaces, host radius/tracking/transition
// vars, both schemes in one file. Same fixture CI runs check-aa.mjs
// against, so criterion 3 is evidenced by a run, not fixtures alone.
const booksShaped = readFileSync(
  new URL("../fixtures/books-shaped-theme.css", import.meta.url),
  "utf8",
);

describe("books-shaped one-file theme", () => {
  it("parity passes both schemes, host vars allowed", () => {
    expect(checkSchemeParity(booksShaped)).toEqual({
      light: { missing: [], extra: [] },
      dark: { missing: [], extra: [] },
    });
  });
  it("AA passes both schemes with var()/calc() derivations resolved", () => {
    expect(checkAaSchemes(booksShaped)).toEqual({ light: [], dark: [] });
  });
  it("a role missing from .dark is not masked by :root", () => {
    const [lightBlock, darkBlock] = booksShaped.split(".dark {");
    const broken = `${lightBlock}.dark {${darkBlock.replace(/--ring:[^;]+;/, "")}`;
    const parity = checkSchemeParity(broken);
    expect(parity.light.missing).toEqual([]);
    expect(parity.dark.missing).toEqual(["ring"]);
  });
  it("unknown roles still fail; sub-AA derived pair fails its scheme", () => {
    const extra = booksShaped.replace(
      "--brand-l: 0.45;",
      "--brand-l: 0.45; --mystery: oklch(0.5 0 0);",
    );
    expect(checkSchemeParity(extra).light.extra).toEqual(["mystery"]);
    // Wash the light brand out: primary-foreground on primary and
    // primary-hover drop below AA in light only.
    const washed = booksShaped.replace("--brand-l: 0.45;", "--brand-l: 0.92;");
    const failures = checkAaSchemes(washed);
    expect(failures.dark).toEqual([]);
    expect(failures.light.map((f) => f.pair)).toEqual([
      ["primary-foreground", "primary"],
      ["primary-foreground", "primary-hover"],
    ]);
  });
});
