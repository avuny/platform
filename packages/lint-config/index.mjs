// Shared boundary + raw-value bans. Theme files (global.css and
// generated token files) are exempt from the raw-value ban by design:
// values live there, roles live everywhere else.
//
// Package homes (.agents/rules/30-boundaries.md): universal packages
// at root packages/ (@avuny/<name>); product-specific packages inside
// products/<product>/packages/ (@avuny/<product>-<name>). A product
// never imports another product's packages, and root packages never
// import product-specific packages.
import { existsSync, readdirSync } from "node:fs";
import { dirname, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import tseslint from "typescript-eslint";

const crossProduct = (others) => ({
  "no-restricted-imports": ["error", { patterns: [
    { group: ["**/products/**"], message: "Cross-product imports are banned; promote shared code to root packages/ first." },
    ...others.map((other) => ({
      group: [`@avuny/${other}-*`],
      message: "Another product's packages are banned; promote shared code to root packages/ first.",
    })),
  ]}],
});
// Products are derived from the workspace layout (products/* with a
// package.json somewhere beneath is a product home), never a
// hardcoded list: a third product gets the cross-product ban the
// day its directory lands, with no config edit (#164).
const repoRootPath = fileURLToPath(new URL("../../", import.meta.url));
const productsDir = resolve(repoRootPath, "products");
export const productNames = existsSync(productsDir)
  ? readdirSync(productsDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort()
  : [];

// Specifier patterns cannot see through relative paths
// (../../../workout/... contains no "/products/"), and
// no-restricted-imports never sees dynamic import(). This rule
// resolves every relative specifier against the importing file and
// bans: crossing into another product, root packages reaching into
// products/, and reaching into another package's src/ by path
// (import the package by name). Config re-exports of the root /
// lint-config files stay legal: they resolve outside any src/.
const segments = (path) => relative(repoRootPath, path).split(sep);
const packageHome = (parts) => {
  if (parts[0] === "packages" && parts[1]) return parts.slice(0, 2).join("/");
  if (parts[0] === "products" && parts[2] === "packages" && parts[3])
    return parts.slice(0, 4).join("/");
  if (parts[0] === "products" && parts[1] && parts[2])
    return parts.slice(0, 3).join("/");
  return null;
};
const noRelativeEscape = {
  meta: { type: "problem", schema: [] },
  create(context) {
    const check = (node, specifier) => {
      if (typeof specifier !== "string" || !specifier.startsWith("."))
        return;
      const from = segments(context.filename);
      const to = segments(resolve(dirname(context.filename), specifier));
      if (to[0] === "..") return;
      const fromProduct = from[0] === "products" ? from[1] : null;
      const toProduct = to[0] === "products" ? to[1] : null;
      if (toProduct && fromProduct && toProduct !== fromProduct)
        context.report({ node, message: `Cross-product import into products/${toProduct}/ is banned; promote shared code to root packages/ first.` });
      else if (toProduct && from[0] === "packages")
        context.report({ node, message: "Universal packages never import product-specific code; depend on a contract/adapter instead." });
      else if (to.includes("src") && packageHome(to) !== packageHome(from) && packageHome(to))
        context.report({ node, message: "Import a package by its name, not by a relative path into its src/." });
    };
    return {
      ImportDeclaration: (node) => check(node, node.source.value),
      ExportAllDeclaration: (node) => check(node, node.source?.value),
      ExportNamedDeclaration: (node) => check(node, node.source?.value),
      // Template-literal sources (import(`../../x`)) carry the
      // specifier in quasis, not source.value (PR #206 review).
      ImportExpression: (node) => {
        if (node.source.type === "Literal") check(node, node.source.value);
        else if (
          node.source.type === "TemplateLiteral" &&
          node.source.expressions.length === 0
        )
          check(node, node.source.quasis[0].value.cooked);
        // A variable/interpolated source cannot be resolved against
        // the boundary, so it is banned rather than ignored
        // (PR #206 external review 8091997037).
        else
          context.report({ node, message: "Dynamic import() with a variable or interpolated source cannot be boundary-checked; use a literal specifier." });
      },
    };
  },
};
export const boundariesPlugin = { rules: { "no-relative-escape": noRelativeEscape } };
// Known CSS length properties for px option B (mirrors
// boundaries.mjs rawValuePatterns; keep the two in step).
const cssPxProperty =
  "width|height|minWidth|maxWidth|minHeight|maxHeight|margin|marginTop|marginBottom|marginLeft|marginRight|marginInline|marginInlineStart|marginInlineEnd|marginBlock|marginBlockStart|marginBlockEnd|padding|paddingTop|paddingBottom|paddingLeft|paddingRight|paddingInline|paddingInlineStart|paddingInlineEnd|paddingBlock|paddingBlockStart|paddingBlockEnd|top|bottom|left|right|inset|insetInline|insetInlineStart|insetInlineEnd|insetBlock|insetBlockStart|insetBlockEnd|gap|rowGap|columnGap|fontSize|lineHeight|letterSpacing|wordSpacing|textIndent|borderRadius|borderTopLeftRadius|borderTopRightRadius|borderBottomLeftRadius|borderBottomRightRadius|borderWidth|borderTopWidth|borderBottomWidth|borderLeftWidth|borderRightWidth|outlineWidth|outlineOffset|flexBasis|backgroundSize|perspective|strokeWidth";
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
    files: ["products/**/*.{ts,tsx,js,jsx,mjs}", "packages/**/*.{ts,tsx,js,jsx,mjs}", "scripts/**/*.{ts,tsx,js,jsx,mjs}", "tests/**/*.{ts,tsx,js,jsx,mjs}", "surfaces/**/*.{ts,tsx,js,jsx,mjs}"],
    ignores: ["**/global.css", "**/*.generated.*", "packages/lint-config/**"],
    rules: {
      "no-restricted-syntax": ["error",
        { selector: "Literal[value=/^#[0-9a-fA-F]{3,8}$/]", message: "Raw hex colour: use a theme role from packages/web-ui or packages/mobile-ui." },
        { selector: "Property[key.name='fontSize'] > Literal", message: "Raw fontSize: use the type scale role." },
        // Px option B (#164): exact px length on a known CSS
        // property only (literal or template); non-CSS data and
        // Tailwind arbitrary values untouched (8091997037).
        { selector: `Property[key.name=/^(${cssPxProperty})$/] > Literal[value=/^-?[0-9]+(\\.[0-9]+)?px$/]`, message: "Raw px in a style object: use a spacing/type role or a Tailwind utility." },
        { selector: `Property[key.name=/^(${cssPxProperty})$/] > TemplateLiteral > TemplateElement[value.raw=/([0-9]px|^px$)/]`, message: "Raw px in a style object: use a spacing/type role or a Tailwind utility." },
      ],
    },
  },
  ...productNames.map((product) => ({
    basePath: repoRoot,
    files: [`products/${product}/**/*.{ts,tsx,js,jsx,mjs}`],
    rules: crossProduct(productNames.filter((name) => name !== product)),
  })),
  {
    basePath: repoRoot,
    files: ["products/**/*.{ts,tsx,js,jsx,mjs}", "packages/**/*.{ts,tsx,js,jsx,mjs}", "scripts/**/*.{ts,tsx,js,jsx,mjs}", "tests/**/*.{ts,tsx,js,jsx,mjs}", "surfaces/**/*.{ts,tsx,js,jsx,mjs}"],
    ignores: ["packages/lint-config/**"],
    plugins: { boundaries: boundariesPlugin },
    rules: { "boundaries/no-relative-escape": "error" },
  },
  {
    basePath: repoRoot,
    files: ["packages/**/*.{ts,tsx,js,jsx,mjs}"],
    ignores: ["packages/lint-config/**"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [
        { group: ["**/products/**", ...productNames.map((name) => `@avuny/${name}-*`)], message: "Universal packages never import product-specific code; depend on a contract/adapter instead." },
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
