# packages/ui — transitional stub, do not build here

Khaled directed 2026-12-22 11:21 EET: UI homes are
`packages/web-ui` (`@avuny/web-ui`, books `packages/ui` migrated
used-only, refactored to the new rules) and `packages/mobile-ui`
(`@avuny/mobile-ui`, same names/props/layers on Uniwind + React
Native Reusables). This stub is renamed/split into those two as
issue #35's first step (owner avuny-agent-030); until then it holds
no components and nothing may import from it. No third ui package,
no silent duplication. `packages/ui-tokens` stays the role-name
contract/parity.

Layers `components -> blocks -> screens -> pages`, never import
upward; primitives private to each UI package; pages are the only
layer calling feature hooks. One component per concept. Detail:
`docs/patterns/ui-layers.md`; rules `.agents/rules/70-frontend.md`.

Storybook (web + native) is the design board: every component,
block and screen state with exact labelled values, dark/light and
EN/AR toggles, before screens are built on it. Runtime user themes
swap CSS variables; AA contrast validation before offering choices.

Single-owner packages. Products depend on them; they never import
from products. Changes are their own PR with all consumers green.
Inherits root `AGENTS.md` and `.agents/rules/`.
