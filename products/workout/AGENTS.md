# products/workout

Personal gym-floor training log. First product to build. Offline-first, English/Arabic RTL, light/dark, guest path with claim-on-signup.

Inherits root `AGENTS.md`, the relevant `surfaces/*/AGENTS.md`, and
`.agents/rules/`. This layer adds product specifics; any exception
to a general rule is written here with its reason. Surfaces:
mobile, web, admin, api.

Own packages: `products/workout/packages/{contracts, db, domain}` — only workout
surfaces import them; never another product's packages. Homes and
promotion rule: `.agents/rules/30-boundaries.md`.

No application code yet — empty structure scaffold.

**Frontend pack — read before building:** [`.agents/rules/70-frontend.md`](../../.agents/rules/70-frontend.md), [headless-features skill](../../.agents/skills/headless-features/SKILL.md), patterns [ui-layers](../../docs/patterns/ui-layers.md), [shared-hooks](../../docs/patterns/shared-hooks.md), [async-combobox](../../docs/patterns/async-combobox.md), [frontend-standards](../../docs/frontend-standards.md).
