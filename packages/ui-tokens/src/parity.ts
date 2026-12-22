import { COLOR_ROLES, HOST_ROLE_PREFIXES, HOST_ROLES } from "./roles.js";

export function parseCssVariables(css: string): Map<string, string> {
  const vars = new Map<string, string>();
  for (const m of css.matchAll(/--([a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
    vars.set(m[1].toLowerCase(), m[2].trim());
  }
  return vars;
}

export interface ParityResult {
  missing: string[];
  extra: string[];
}

// A consuming theme must declare every contract role exactly once per
// scheme. Missing roles fail; unknown roles fail unless they are
// host-owned (radius/shadow/font/brand) or generated --color-* maps.
export function checkParity(css: string): ParityResult {
  const vars = parseCssVariables(css);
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

export function checkSchemeParity(schemes: {
  light: string;
  dark: string;
}): Record<"light" | "dark", ParityResult> {
  return { light: checkParity(schemes.light), dark: checkParity(schemes.dark) };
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
