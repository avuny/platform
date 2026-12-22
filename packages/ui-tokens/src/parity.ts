import { COLOR_ROLES, HOST_ROLE_PREFIXES, HOST_ROLES } from "./roles.js";

export type ThemeScheme = "light" | "dark";

export function parseCssVariables(css: string): Map<string, string> {
  const vars = new Map<string, string>();
  for (const m of css.matchAll(/--([a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
    vars.set(m[1].toLowerCase(), m[2].trim());
  }
  return vars;
}

// Extract the body of every block whose selector names a scheme:
// light is `:root` (incl. `:root:not(.dark)`) or `@variant light`;
// dark is `.dark`, `:root.dark`, `[data-theme="dark"]` or
// `@variant dark`. Blocks may nest inside `@layer` etc. A consuming
// app authors both schemes in one global.css, so the schemes are
// extracted separately: a role declared only in `:root` must never
// mask the same role missing from `.dark`.
const SCHEME_SELECTORS: Record<ThemeScheme, RegExp> = {
  light: /(?:^|[\s,{};])(?::root(?!\.dark\b)(?::not\(\.dark\))?|@variant\s+light\b|\[data-theme=(?:"light"|'light'|light)\])\s*\{/g,
  dark: /(?:^|[\s,{};])(?:\.dark\b|:root\.dark\b|@variant\s+dark\b|\[data-theme=(?:"dark"|'dark'|dark)\])\s*\{/g,
};

function blockBody(css: string, openBrace: number): string {
  let depth = 0;
  for (let i = openBrace; i < css.length; i++) {
    if (css[i] === "{") depth++;
    else if (css[i] === "}" && --depth === 0) return css.slice(openBrace + 1, i);
  }
  return css.slice(openBrace + 1);
}

export function parseSchemeVariables(
  css: string,
): Record<ThemeScheme, Map<string, string>> {
  const schemes: Record<ThemeScheme, Map<string, string>> = {
    light: new Map(),
    dark: new Map(),
  };
  for (const scheme of ["light", "dark"] as const) {
    for (const m of css.matchAll(SCHEME_SELECTORS[scheme])) {
      const openBrace = (m.index ?? 0) + m[0].length - 1;
      for (const [name, value] of parseCssVariables(blockBody(css, openBrace))) {
        schemes[scheme].set(name, value);
      }
    }
  }
  // No scheme blocks at all: a bare variable list is one scheme's
  // authored values, treated as light (the historic single-file shape).
  if (schemes.light.size === 0 && schemes.dark.size === 0) {
    schemes.light = parseCssVariables(css);
  }
  return schemes;
}

// Legacy two-file shape: each file authors one scheme, commonly in a
// bare `:root` block even for dark. When the requested scheme has no
// block but the file declares exactly one scheme block, that block is
// the file's authored scheme. The one-file entry points below do not
// use this: there, a missing `.dark` block fails as missing.
export function parseSingleSchemeVariables(
  css: string,
  scheme: ThemeScheme,
): Map<string, string> {
  const schemes = parseSchemeVariables(css);
  if (schemes[scheme].size > 0) return schemes[scheme];
  const other = scheme === "light" ? schemes.dark : schemes.light;
  return other;
}

export interface ParityResult {
  missing: string[];
  extra: string[];
}

function parityOf(vars: Map<string, string>): ParityResult {
  const contract = new Set<string>(COLOR_ROLES);
  const missing = COLOR_ROLES.filter((role) => !vars.has(role));
  const extra = [...vars.keys()].filter(
    (name) =>
      !contract.has(name) &&
      !name.startsWith("color-") &&
      !(HOST_ROLES as readonly string[]).includes(name) &&
      !HOST_ROLE_PREFIXES.some((prefix) => name.startsWith(prefix)),
  );
  return { missing: [...missing], extra };
}

// A consuming theme must declare every contract role exactly once per
// scheme. Missing roles fail; unknown roles fail unless they are
// host-owned (brand/neutral derivation, radius scale, tracking,
// transition, shadow/font) or generated --color-* maps. With no
// scheme argument the light (`:root`) block is checked; a role only
// in `.dark` does not satisfy light, and vice versa.
export function checkParity(
  css: string,
  scheme: ThemeScheme = "light",
): ParityResult {
  return parityOf(parseSingleSchemeVariables(css, scheme));
}

// One-file shape (the consuming-app global.css): pass the whole file.
// Legacy two-file shape: pass { light, dark } authored separately.
export function checkSchemeParity(
  theme: string | Record<ThemeScheme, string>,
): Record<ThemeScheme, ParityResult> {
  if (typeof theme === "string") {
    const schemes = parseSchemeVariables(theme);
    return { light: parityOf(schemes.light), dark: parityOf(schemes.dark) };
  }
  return {
    light: checkParity(theme.light, "light"),
    dark: checkParity(theme.dark, "dark"),
  };
}

// Generated mapping consumed by Tailwind-style utilities
// (bg-primary, text-foreground). Generated files are never
// hand-edited; drift between this render and a committed generated
// file fails the parity test.
export function renderThemeCss(): string {
  const lines = COLOR_ROLES.map(
    (role) => `  --color-${role}: var(--${role});`,
  );
  return `@theme inline {\n${lines.join("\n")}\n}\n`;
}

export function checkGeneratedDrift(committed: string): boolean {
  return committed.trim() === renderThemeCss().trim();
}
