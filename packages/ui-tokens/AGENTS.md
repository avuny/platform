# packages/ui-tokens

Theme role definitions and generators (css/ts). Role names only; per-app values live in each app `global.css`. Generated files never hand-edited; parity test fails on drift.

Single-owner package. Products depend on it; it never imports from
products. Changes are their own PR with all consumers green.
Inherits root `AGENTS.md` and `.agents/rules/`.
