# packages/mobile-ui

Mobile mirror of `packages/web-ui` (same names/props/layers) on
Uniwind + React Native Reusables, source owned in-repo (issue #35).
Only primitives mirroring a books-used web-ui component; no
NativeWind variants. Role names, no values.

Single-owner package (avuny-agent-030 lane). Products depend on it;
it never imports from products. Changes are their own PR with all
consumers green. Inherits root `AGENTS.md` and `.agents/rules/`.

**Frontend pack — read before building:** [`.agents/rules/70-frontend.md`](../../.agents/rules/70-frontend.md), [headless-features skill](../../.agents/skills/headless-features/SKILL.md), patterns [ui-layers](../../docs/patterns/ui-layers.md), [shared-hooks](../../docs/patterns/shared-hooks.md), [async-combobox](../../docs/patterns/async-combobox.md), [frontend-standards](../../docs/frontend-standards.md).
