// Frontend boundary presets, refactored from the books frontend
// pack for platform homes (packages/web-ui + packages/mobile-ui, product features,
// product api-client). Rules: .agents/rules/70-frontend.md.
// Consumers spread a preset LAST in their flat config: flat config
// replaces a rule's options, so each file group lists ALL its
// restrictions in its final entry (probe: boundaries.test.mjs).
// LEVEL is error from zero (docs/frontend-standards.md lint gate:
// platform starts at zero, machine-checked day one); wired into
// packages/web-ui + packages/mobile-ui eslint configs (issue #66),
// no legacy gap to warn on.
import tseslint from "typescript-eslint";

export const LEVEL = "error";

const restrict = (files, ...patterns) => ({
  files,
  plugins: { "@typescript-eslint": tseslint.plugin },
  rules: {
    "no-restricted-imports": "off",
    "@typescript-eslint/no-restricted-imports": [LEVEL, { patterns }],
  },
});

const primitives = {
  group: ["@avuny/web-ui/components/*", "@avuny/mobile-ui/components/*",
    "@avuny/*/components/*",
    "radix-ui", "@radix-ui/*", "@base-ui/*", "@rn-primitives/*"],
  message: "Use a block, screen or page. Primitives stay inside the UI package.",
};
const deepPath = {
  group: ["**/packages/*/src/*", "**/products/*/packages/*/src/*"],
  message: "Import a package by its name, not by a relative path.",
};
// Universal packages never import product-specific code
// (.agents/rules/30-boundaries.md). Folded into the ui presets
// because spreading a preset last replaces the root config's
// no-restricted-imports entry for ui src files; *-features is
// carved out here and governed by featureRuntime/pages below.
const product = [
  { group: ["**/products/**"],
    message: "Universal packages never import product-specific code; depend on a contract/adapter instead." },
  { regex: "^@avuny/(erp|workout)-(?!features(/|$))",
    message: "Universal packages never import product-specific code; depend on a contract/adapter instead." },
];
const platform = {
  group: ["react-dom", "react-dom/*", "react-native", "react-native-*",
    "@react-native*", "@react-navigation", "@react-navigation/*",
    "expo", "expo-*", "lucide-react", "lucide-react-native",
    "@tanstack/react-router", "@tanstack/react-router/*",
    "expo-router", "expo-router/*", "@avuny/web-ui", "@avuny/web-ui/*",
    "@avuny/mobile-ui", "@avuny/mobile-ui/*"],
  message: "Features run on web and mobile. Inject platform behaviour through an adapter.",
};
const apiClient = {
  group: ["@avuny/*-api-client", "@avuny/*-api-client/*"],
  message: "Only *-api.ts files in features talk to the API client.",
};
const router = {
  group: ["@tanstack/react-router", "@tanstack/react-router/*",
    "expo-router", "expo-router/*", "@react-navigation/*"],
  message: "Shared packages never navigate. Take a callback prop.",
};
const serverState = {
  group: ["@tanstack/react-query", "@tanstack/react-query/*"],
  message: "UI is presentational. Fetch in features and pass props.",
};
const featureRuntime = {
  group: ["@avuny/*-features", "@avuny/*-features/*"],
  allowTypeImports: true,
  message: "Only pages/ may use feature hooks. Elsewhere use import type.",
};

// Styling bans for blocks/screens/pages: semantic role tokens and
// logical RTL utilities only. Values live in per-app global.css and
// ui role definitions (two-layer theme), nowhere else.
const palette =
  "slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose";
export const stylingPatterns = [
  {
    selector: `Literal[value=/(^|\\s|:)(bg|text|border|ring|outline|fill|stroke|from|via|to|shadow|decoration|divide|caret)-((${palette})-\\d{2,3}|white|black|\\[#)/]`,
    message: "Use a semantic token (bg-card, text-foreground, ...).",
  },
  {
    selector: "TemplateElement[value.raw=/(^|\\s|:)(bg|text|border|ring|outline|fill|stroke|from|via|to|shadow|decoration|divide|caret)-((slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\\d{2,3}|white|black|\\[#)/]",
    message: "Use a semantic token (bg-card, text-foreground, ...).",
  },
  {
    selector: "Literal[value=/^#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/]",
    message: "Raw colours live only in per-app global.css theme values.",
  },
  {
    selector: "Literal[value=/(^|\\s|:)-?(pl|pr|ml|mr)-(\\d|\\[|px|auto)|(^|\\s|:)text-(left|right)(\\s|$)/]",
    message: "Use logical utilities (ps-, pe-, ms-, me-, text-start) for RTL.",
  },
  {
    selector: "TemplateElement[value.raw=/(^|\\s|:)-?(pl|pr|ml|mr)-(\\d|\\[|px|auto)|(^|\\s|:)text-(left|right)(\\s|$)/]",
    message: "Use logical utilities (ps-, pe-, ms-, me-, text-start) for RTL.",
  },
  {
    selector: "Property[key.name='fontSize'] > Literal",
    message: "Raw fontSize: use the type scale role.",
  },
  {
    selector: "JSXAttribute[name.name='style'] ObjectExpression",
    message: "No inline style objects. Use className (runtime values: named eslint-disable with reason).",
  },
  {
    selector: "CallExpression[callee.object.name='StyleSheet'][callee.property.name='create']",
    message: "No StyleSheet.create. Use className (Uniwind).",
  },
];
const styling = (files) => ({
  files,
  rules: { "no-restricted-syntax": [LEVEL, ...stylingPatterns] },
});

// Product host apps: composition roots. May import router, query,
// features and (to configure it) the api client; never primitives.
export const apps = [
  restrict(["src/**/*.{ts,tsx}", "app/**/*.{ts,tsx}"], primitives, deepPath),
  styling(["src/**/*.tsx", "app/**/*.tsx"]),
];

// Headless features: platform-free; api client only in *-api.ts.
export const features = [
  restrict(["src/**/*.{ts,tsx}"], platform, apiClient, deepPath),
  restrict(["src/**/*-api.ts"], platform, deepPath),
  {
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-globals": [LEVEL, "window", "document",
        "localStorage", "sessionStorage", "navigator"],
    },
  },
];

// packages/web-ui + packages/mobile-ui: presentational; pages
// alone may call feature hooks. Each bans the other's platform.
// Flat config replaces a rule's options per file group, so the
// platform ban is folded into every group's final restrict entry
// alongside all uiBase patterns — a trailing platform-only entry
// would silently drop the presentational bans (033 review, PR #34).
const uiPreset = (platformBan) => [
  restrict(["src/**/*.{ts,tsx}"],
    apiClient, router, serverState, featureRuntime, deepPath,
    ...product, platformBan),
  restrict(["src/**/pages/**/*.{ts,tsx}"],
    apiClient, router, serverState, deepPath, ...product,
    platformBan),
  styling(["src/**/{blocks,screens,pages}/**/*.tsx"]),
];
export const webUi = uiPreset({
  group: ["react-native", "react-native-*", "lucide-react-native", "expo", "expo-*",
    "@avuny/mobile-ui", "@avuny/mobile-ui/*"],
  message: "web-ui: no native imports. Mirror the component in mobile-ui.",
});
export const mobileUi = uiPreset({
  group: ["react-dom", "react-dom/*", "lucide-react",
    "@avuny/web-ui", "@avuny/web-ui/*"],
  message: "mobile-ui: no web imports. Mirror the component in web-ui.",
});
