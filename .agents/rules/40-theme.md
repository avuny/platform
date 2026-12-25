# Theme

- `packages/web-ui` + `packages/mobile-ui` hold components/roles (`bg-primary`,
  `text-foreground`), no values. Each app injects values in its own
  `global.css`, generated from `packages/ui-tokens` role definitions.
- Raw hex and raw `fontSize` outside theme files fail lint (`packages/lint-config/index.mjs`).
- Raw `px` is **not** lint-enforced: `1px` hairlines are wanted, so a ban needs
  scoping first. Take px from the token scale; review catches what lint cannot.
- Runtime user themes swap CSS variable values only, no rebuild.
  Any user-selectable theme/accent passes AA contrast validation
  automatically before being offered.
