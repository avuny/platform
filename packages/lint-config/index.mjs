// Shared boundary + raw-value bans. Theme files (global.css and
// generated token files) are exempt from the raw-value ban by design:
// values live there, roles live everywhere else.
export default [
  {
    files: ["products/**/*.{ts,tsx,js,jsx,mjs}", "packages/**/*.{ts,tsx,js,jsx,mjs}"],
    ignores: ["**/global.css", "**/*.generated.*", "packages/lint-config/**"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [
        { group: ["**/products/**"], message: "Cross-product imports are banned; extract shared code to packages/." },
      ]}],
      "no-restricted-syntax": ["error",
        { selector: "Literal[value=/^#[0-9a-fA-F]{3,8}$/]", message: "Raw hex colour: use a theme role from packages/ui." },
        { selector: "Property[key.name='fontSize'] > Literal", message: "Raw fontSize: use the type scale role." },
      ],
    },
  },
];
