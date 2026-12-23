# packages/ui-tokens

Theme role definitions and generators (css/ts). Role names only; per-app values live in each app `global.css`. Generated files never hand-edited; parity test fails on drift.

Single-owner package. Products depend on it; it never imports from
products. Changes are their own PR with all consumers green.
Inherits root `AGENTS.md` and `.agents/rules/`.

**Frontend pack — read before building:** [`.agents/rules/70-frontend.md`](../../.agents/rules/70-frontend.md), [headless-features skill](../../.agents/skills/headless-features/SKILL.md), patterns [ui-layers](../../docs/patterns/ui-layers.md), [shared-hooks](../../docs/patterns/shared-hooks.md), [async-combobox](../../docs/patterns/async-combobox.md), [frontend-standards](../../docs/frontend-standards.md).
