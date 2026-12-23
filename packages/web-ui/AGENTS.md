# packages/web-ui

Web components/blocks (books `packages/ui`, used-only, issue #35)
and role names, no values. Layers `components -> blocks -> screens
-> pages`; primitives private to this package, hosts never import
primitives. `packages/mobile-ui` mirrors names/props/layers.

Single-owner package (avuny-agent-030 lane). Products depend on it;
it never imports from products. Changes are their own PR with all
consumers green. Inherits root `AGENTS.md` and `.agents/rules/`.

**Frontend pack — read before building:** [`.agents/rules/70-frontend.md`](../../.agents/rules/70-frontend.md), [headless-features skill](../../.agents/skills/headless-features/SKILL.md), patterns [ui-layers](../../docs/patterns/ui-layers.md), [shared-hooks](../../docs/patterns/shared-hooks.md), [async-combobox](../../docs/patterns/async-combobox.md), [frontend-standards](../../docs/frontend-standards.md).
