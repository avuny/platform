// Shared boundary + raw-value bans. Theme files (global.css and
// generated token files) are exempt from the raw-value ban by design:
// values live there, roles live everywhere else.
//
// Package homes (.agents/rules/30-boundaries.md): universal packages
// at root packages/ (@avuny/<name>); product-specific packages inside
// products/<product>/packages/ (@avuny/<product>-<name>). A product
// never imports another product's packages, and root packages never
// import product-specific packages.
import tseslint from "typescript-eslint";

const crossProduct = (other) => ({
  "no-restricted-imports": ["error", { patterns: [
    { group: ["**/products/**"], message: "Cross-product imports are banned; promote shared code to root packages/ first." },
    { group: [`@avuny/${other}-*`], message: `Another product's packages are banned; promote shared code to root packages/ first.` },
  ]}],
});
// basePath anchors the files patterns below to the repo root, so the
// bans enforce identically from root `eslint .` and from a package's
// own `eslint .` (which re-exports the root config).
const repoRoot = new URL("../../", import.meta.url).pathname;

export default [
  // TypeScript parsing + recommended rules (books eslint-config base
  // shape); boundary/raw-value bans below layer on top.
  ...tseslint.configs.recommended.map((config) => ({
    ...config,
    files: ["**/*.{ts,tsx}"],
  })),
  {
    basePath: repoRoot,
    files: ["products/**/*.{ts,tsx,js,jsx,mjs}", "packages/**/*.{ts,tsx,js,jsx,mjs}"],
    ignores: ["**/global.css", "**/*.generated.*", "packages/lint-config/**"],
    rules: {
      "no-restricted-syntax": ["error",
        { selector: "Literal[value=/^#[0-9a-fA-F]{3,8}$/]", message: "Raw hex colour: use a theme role from packages/web-ui or packages/mobile-ui." },
        { selector: "Property[key.name='fontSize'] > Literal", message: "Raw fontSize: use the type scale role." },
      ],
    },
  },
  {
    basePath: repoRoot,
    files: ["products/workout/**/*.{ts,tsx,js,jsx,mjs}"],
    rules: crossProduct("erp"),
  },
  {
    basePath: repoRoot,
    files: ["products/erp/**/*.{ts,tsx,js,jsx,mjs}"],
    rules: crossProduct("workout"),
  },
  {
    basePath: repoRoot,
    files: ["packages/**/*.{ts,tsx,js,jsx,mjs}"],
    ignores: ["packages/lint-config/**"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [
        { group: ["**/products/**", "@avuny/workout-*", "@avuny/erp-*"], message: "Universal packages never import product-specific code; depend on a contract/adapter instead." },
      ]}],
    },
  },
  // @avuny/auth/contracts purity (D-0004, Khaled 2026-12-22): the
  // contracts entry is client-safe, so it (and errors.ts, its only
  // local dependency) may import zod and ./errors.js only — never
  // core, crypto, drizzle, hono, ports, or any server code. A
  // frontend importing ./contracts must never pull server code.
  {
    basePath: repoRoot,
    files: ["packages/auth/src/contracts.ts", "packages/auth/src/errors.ts"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [
        { regex: "^(?!@avuny/zod$|zod$|\\./errors\\.js$).+",
          message: "auth/contracts purity (D-0004): only zod and ./errors.js may be imported here; server code (core/crypto/drizzle/hono/ports) must never reach clients." },
      ]}],
    },
  },
];
