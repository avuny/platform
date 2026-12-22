# @avuny/ui-tokens

Theme role definitions and generators (css/ts). Role names only; per-app values live in each app `global.css`. Generated files never hand-edited; parity test fails on drift.

- `COLOR_ROLES` / `CONTRAST_PAIRS`: the role contract (books role set, #38 analysis).
- `checkSchemeParity(globalCss)`: fails when a consuming theme misses or invents a role; `:root` (light) and `.dark` blocks in the one authored `global.css` are extracted and checked separately, so neither scheme masks the other. Host derivation vars (`--brand-*`, `--neutral-h`, radius scale, tracking, transition defaults) are allowed; anything else unknown fails.
- `renderThemeCss()` / `checkGeneratedDrift(css)`: generated `--color-*` mapping and drift gate.
- `checkAaSchemes(globalCss)`: AA 4.5:1 proof per text pair, both schemes authored separately; `var()`/`calc()` derivations over host vars resolve before parsing. Legacy `{ light, dark }` two-file input still works for both checks.
- `scripts/check-aa.mjs <global.css>`: same proof as a CI-runnable script (after `build`), wired in CI against `fixtures/books-shaped-theme.css` until a consuming app theme lands.
- `storybookGlobals`: shared dark/light + EN/AR (RTL) toolbar fixtures for web-ui/mobile-ui stories.
