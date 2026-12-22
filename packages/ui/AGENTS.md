# packages/ui

The one UI package: shared components and role names (`bg-primary`,
`text-foreground`), no values. Web and native surfaces inside it
mirror layers, folders, names and props; only markup differs.
Domain blocks/screens/pages start product-specific and promote here
only at second real need.

Layers `components -> blocks -> screens -> pages`, never import
upward; primitives private to this package; pages are the only
layer calling feature hooks. One component per concept. Detail:
`docs/patterns/ui-layers.md`; rules `.agents/rules/70-frontend.md`.

Storybook (web + native) is the design board: every component,
block and screen state with exact labelled values, dark/light and
EN/AR toggles, before screens are built on it. Runtime user themes
swap CSS variables; AA contrast validation before offering choices.

Single-owner package. Products depend on it; it never imports from
products. Changes are their own PR with all consumers green.
Inherits root `AGENTS.md` and `.agents/rules/`.
