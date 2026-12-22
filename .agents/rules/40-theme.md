# Theme

- `packages/web-ui` + `packages/mobile-ui` hold components and role
  names (`bg-primary`, `text-foreground`), no values. Each app injects values in its own
  `global.css`, generated from `packages/ui-tokens` role definitions.
- Raw hex / px / fontSize outside theme files fail lint.
- Runtime user themes swap CSS variable values only, no rebuild.
  Any user-selectable theme/accent passes AA contrast validation
  automatically before being offered.
