# @avuny/ui-tokens

Theme role definitions and generators (css/ts). Role names only; per-app values live in each app `global.css`. Generated files never hand-edited; parity test fails on drift.

- `COLOR_ROLES` / `CONTRAST_PAIRS`: the role contract (books role set, #38 analysis).
- `checkSchemeParity({ light, dark })`: fails when a consuming theme misses or invents a role.
- `renderThemeCss()` / `checkGeneratedDrift(css)`: generated `--color-*` mapping and drift gate.
- `checkAaSchemes({ light, dark })`: AA 4.5:1 proof per text pair, both schemes authored separately.
- `scripts/check-aa.mjs <light.css> <dark.css>`: same proof as a CI-runnable script (after `build`).
- `storybookGlobals`: shared dark/light + EN/AR (RTL) toolbar fixtures for web-ui/mobile-ui stories.
