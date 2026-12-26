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
// Generated clients: product packages (@avuny/<product>-api-client)
// and the in-host Orval output (src/api/**, reached relatively as
// ../../api/index.js). Only *-api.ts files in features may import
// either; screens/forms consume the normalised *-api.ts surface.
const apiClient = {
  group: ["@avuny/*-api-client", "@avuny/*-api-client/*"],
  message: "Only *-api.ts files in features talk to the generated API client.",
};
const generatedRelative = {
  regex: "(^|/)api(/|$)",
  message: "Only *-api.ts files in features import the generated client (src/api/**).",
};
// The universal headless kit (@avuny/api-client: errors/form/
// mutator/cursor/list-state/boundary) is not a generated client:
// features and host apps use its entries directly (sign-in-form,
// api-mutator). Presentational ui packages may not: they receive
// props and callbacks, never kit state or wire errors. The old
// "@avuny/*-api-client" pattern never matched "@avuny/api-client",
// so this ban was silently absent from the ui presets (#164).
const kitClient = {
  group: ["@avuny/api-client", "@avuny/api-client/*"],
  message: "UI is presentational. Use @avuny/api-client kit entries in features/apps and pass props.",
};
// Dynamic import() bypasses no-restricted-imports, so the banned
// families are also banned as ImportExpression sources in the
// features/ui presets, matching each preset's static bans
// (query/router/opposite-UI included, PR #206 external review).
// A template-literal source has no source.value, so it gets its
// own selector; ui/feature presets also ban non-literal sources
// outright (no ui/feature code uses dynamic import today, #164
// audit), while host apps keep dynamic import for lazy
// composition and only lose the cross-product/template escapes.
const dynamicPatterns = (fragments, { banNonLiteral = false, banVariable = false } = {}) => {
  const source = fragments.join("|");
  const patterns = [
    {
      selector: `ImportExpression[source.value=/(${source})/]`,
      message: "Dynamic import() must not bypass boundary bans; use a static import in the allowed layer.",
    },
    {
      selector: `ImportExpression > TemplateLiteral > TemplateElement[value.raw=/(${source})/]`,
      message: "Dynamic import() must not bypass boundary bans; use a static import in the allowed layer.",
    },
  ];
  if (banNonLiteral)
    patterns.push({
      selector: "ImportExpression:not([source.type='Literal'])",
      message: "Dynamic import() with a non-literal source is banned in ui/features; use a static import in the allowed layer.",
    });
  // Hosts keep literal/template lazy imports, but a variable or
  // interpolated source cannot be checked against the cross-product
  // ban, so it is banned outright (PR #206 external review
  // 8091997037: import(target) crossed the boundary unchecked).
  if (banVariable)
    patterns.push(
      {
        selector: "ImportExpression:not([source.type='Literal']):not([source.type='TemplateLiteral'])",
        message: "Dynamic import() with a variable source cannot be boundary-checked; use a literal specifier.",
      },
      {
        selector: "ImportExpression > TemplateLiteral > :not(TemplateElement)",
        message: "Dynamic import() with an interpolated source cannot be boundary-checked; use a literal specifier.",
      },
    );
  return patterns;
};
const dynamicBase = [
  "api-client",
  "(^|\\x2f)api(\\x2f|$|\\.)",
  "\\x2fproducts\\x2f",
  "@avuny\\x2f(erp|workout)-",
  "components\\x2f",
];
const routerDynamic = [
  "@tanstack\\x2freact-router",
  "expo-router",
  "@react-navigation",
];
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
// Raw-value bans (root config, index.mjs): every preset entry
// that sets no-restricted-syntax replaces the root entry for its
// file group, so each such entry must carry these or hex/
// fontSize/px silently un-ban there (PR #206 external review).
// Known CSS length properties for px option B: a px value on any
// other key is data/config, not a style object (8091997037).
const cssPxProperty =
  "width|height|minWidth|maxWidth|minHeight|maxHeight|margin|marginTop|marginBottom|marginLeft|marginRight|marginInline|marginInlineStart|marginInlineEnd|marginBlock|marginBlockStart|marginBlockEnd|padding|paddingTop|paddingBottom|paddingLeft|paddingRight|paddingInline|paddingInlineStart|paddingInlineEnd|paddingBlock|paddingBlockStart|paddingBlockEnd|top|bottom|left|right|inset|insetInline|insetInlineStart|insetInlineEnd|insetBlock|insetBlockStart|insetBlockEnd|gap|rowGap|columnGap|fontSize|lineHeight|letterSpacing|wordSpacing|textIndent|borderRadius|borderTopLeftRadius|borderTopRightRadius|borderBottomLeftRadius|borderBottomRightRadius|borderWidth|borderTopWidth|borderBottomWidth|borderLeftWidth|borderRightWidth|outlineWidth|outlineOffset|flexBasis|backgroundSize|perspective|strokeWidth";
export const rawValuePatterns = [
  {
    selector: "Literal[value=/^#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/]",
    message: "Raw colours live only in per-app global.css theme values.",
  },
  {
    selector: "Property[key.name='fontSize'] > Literal",
    message: "Raw fontSize: use the type scale role.",
  },
  {
    // Px option B (#164, delta 138): raw px banned in CSS style
    // objects only — a known CSS property whose value is exactly a
    // px length. Non-CSS data ({ viewport: "16px" }) and Tailwind
    // arbitrary values (w-[16px], class strings) stay untouched.
    selector: `Property[key.name=/^(${cssPxProperty})$/] > Literal[value=/^-?[0-9]+(\\.[0-9]+)?px$/]`,
    message: "Raw px in a style object: use a spacing/type role or a Tailwind utility.",
  },
  {
    // Template values are the same style value ({ width: `16px` }
    // or `${n}px`); the quasi carrying the px unit is banned.
    selector: `Property[key.name=/^(${cssPxProperty})$/] > TemplateLiteral > TemplateElement[value.raw=/([0-9]px|^px$)/]`,
    message: "Raw px in a style object: use a spacing/type role or a Tailwind utility.",
  },
];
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
    selector: "Literal[value=/(^|\\s|:)-?(pl|pr|ml|mr)-(\\d|\\[|px|auto)|(^|\\s|:)text-(left|right)(\\s|$)/]",
    message: "Use logical utilities (ps-, pe-, ms-, me-, text-start) for RTL.",
  },
  {
    selector: "TemplateElement[value.raw=/(^|\\s|:)-?(pl|pr|ml|mr)-(\\d|\\[|px|auto)|(^|\\s|:)text-(left|right)(\\s|$)/]",
    message: "Use logical utilities (ps-, pe-, ms-, me-, text-start) for RTL.",
  },
  ...rawValuePatterns,
  {
    selector: "JSXAttribute[name.name='style'] ObjectExpression",
    message: "No inline style objects. Use className (runtime values: named eslint-disable with reason).",
  },
  {
    selector: "CallExpression[callee.object.name='StyleSheet'][callee.property.name='create']",
    message: "No StyleSheet.create. Use className (Uniwind).",
  },
];
// Cross-product bans folded into a preset: spreading a preset last
// replaces the root config's no-restricted-imports entry for those
// files, so a host preset without these patterns would silently
// drop the root cross-product ban (#164 host wiring).
const crossPatterns = (otherProducts) => [
  { group: ["**/products/**"],
    message: "Cross-product imports are banned; promote shared code to root packages/ first." },
  ...otherProducts.map((other) => ({
    group: [`@avuny/${other}-*`],
    message: "Another product's packages are banned; promote shared code to root packages/ first.",
  })),
];
const crossDynamic = (otherProducts) =>
  dynamicPatterns(
    [
      "\\x2fproducts\\x2f",
      ...otherProducts.map((other) => `@avuny\\x2f${other}-`),
    ],
    { banVariable: true },
  );

// Product host apps: composition roots. May import router, query,
// features and (to configure it) the api client; never primitives.
// otherProducts names every other product so the cross-product ban
// survives the preset spread (see crossPatterns).
export const appsFor = ({ otherProducts = [] } = {}) => [
  restrict(["src/**/*.{ts,tsx}", "app/**/*.{ts,tsx}"],
    primitives, deepPath, ...crossPatterns(otherProducts)),
  {
    files: ["src/**/*.tsx", "app/**/*.tsx"],
    rules: { "no-restricted-syntax": [LEVEL, ...stylingPatterns, ...crossDynamic(otherProducts)] },
  },
  {
    files: ["src/**/*.ts", "app/**/*.ts"],
    rules: { "no-restricted-syntax": [LEVEL, ...rawValuePatterns, ...crossDynamic(otherProducts)] },
  },
];
export const apps = appsFor();

// Headless features: platform-free; generated api client only in
// *-api.ts (tests may import it to mock that boundary, named in
// sign-in.test.ts). prefix anchors the preset where features live:
// "src" for a *-features package, "src/features" for in-host
// features (products/erp/web today). Styling + dynamic-bypass share
// the final tsx entry so flat-config replacement drops neither.
// headless=false is the in-host shape (erp/web src/features today):
// those modules compose web-ui blocks, so the platform-free ban
// would flag shipped code, not a boundary break. They still never
// navigate, never touch the generated client outside *-api.ts, and
// take the host's other-platform ban. The headless preset stays
// the rule for shared *-features packages.
export const featuresFor = ({ prefix = "src", otherProducts = [], headless = true, platformBan = null } = {}) => {
  const layer = headless ? [platform] : [router, ...(platformBan ? [platformBan] : [])];
  // Dynamic fragments mirror the static layer: headless features
  // lose every platform family; in-host features lose router plus
  // whichever platform family platformBan names.
  const banGroup = platformBan?.group ?? [];
  const dynamic = dynamicPatterns(
    [
      ...dynamicBase,
      ...routerDynamic,
      ...(headless
        ? ["react-dom", "react-native", "expo", "lucide-react",
           "@avuny\\x2f(web-ui|mobile-ui)"]
        : [
            ...(banGroup.includes("react-native")
              ? ["react-native", "expo", "@avuny\\x2fmobile-ui"] : []),
            ...(banGroup.includes("react-dom")
              ? ["react-dom", "@avuny\\x2fweb-ui"] : []),
          ]),
    ],
    { banNonLiteral: true },
  );
  return [
  restrict([`${prefix}/**/*.{ts,tsx}`],
    ...layer, apiClient, generatedRelative, primitives, deepPath,
    ...crossPatterns(otherProducts)),
  restrict([`${prefix}/**/*-api.ts`, `${prefix}/**/*.test.{ts,tsx}`],
    ...layer, primitives, deepPath, ...crossPatterns(otherProducts)),
  {
    files: [`${prefix}/**/*.ts`],
    rules: { "no-restricted-syntax": [LEVEL, ...rawValuePatterns, ...dynamic] },
  },
  {
    files: [`${prefix}/**/*.tsx`],
    rules: { "no-restricted-syntax": [LEVEL, ...stylingPatterns, ...dynamic] },
  },
  {
    files: [`${prefix}/**/*.{ts,tsx}`],
    rules: {
      "no-restricted-globals": [LEVEL, "window", "document",
        "localStorage", "sessionStorage", "navigator"],
    },
  },
  ];
};
export const features = featuresFor();

// packages/web-ui + packages/mobile-ui: presentational; pages
// alone may call feature hooks. Each bans the other's platform.
// Flat config replaces a rule's options per file group, so the
// platform ban is folded into every group's final restrict entry
// alongside all uiBase patterns — a trailing platform-only entry
// would silently drop the presentational bans (033 review, PR #34).
const uiPreset = (platformBan, dynamicFragments) => {
  const dynamic = dynamicPatterns(
    [...dynamicBase, ...routerDynamic, "@tanstack\\x2freact-query",
     ...dynamicFragments],
    { banNonLiteral: true },
  );
  return [
  restrict(["src/**/*.{ts,tsx}"],
    apiClient, kitClient, router, serverState, featureRuntime, deepPath,
    ...product, platformBan),
  restrict(["src/**/pages/**/*.{ts,tsx}"],
    apiClient, kitClient, router, serverState, deepPath, ...product,
    platformBan),
  {
    files: ["src/**/*.{ts,tsx}"],
    rules: { "no-restricted-syntax": [LEVEL, ...rawValuePatterns, ...dynamic] },
  },
  // Styling entry is last for blocks/screens/pages tsx, so it must
  // carry the dynamic patterns too or flat-config replacement
  // drops them.
  {
    files: ["src/**/{blocks,screens,pages}/**/*.tsx"],
    rules: {
      "no-restricted-syntax": [LEVEL, ...stylingPatterns, ...dynamic],
    },
  },
  ];
};
export const webUi = uiPreset(
  {
    group: ["react-native", "react-native-*", "lucide-react-native", "expo", "expo-*",
      "@avuny/mobile-ui", "@avuny/mobile-ui/*"],
    message: "web-ui: no native imports. Mirror the component in mobile-ui.",
  },
  ["react-native", "lucide-react-native", "expo", "@avuny\\x2fmobile-ui"],
);
export const mobileUi = uiPreset(
  {
    group: ["react-dom", "react-dom/*", "lucide-react",
      "@avuny/web-ui", "@avuny/web-ui/*"],
    message: "mobile-ui: no web imports. Mirror the component in web-ui.",
  },
  ["react-dom", "lucide-react($|\\x2f)", "@avuny\\x2fweb-ui"],
);
