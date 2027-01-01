# products/erp

ERP successor identity of books. Web + admin + mobile + api, English/Arabic RTL from the first design step. Mobile base in the 032 lane (2026-12-22); online-first stance provisional pending a direct khni ruling (see mobile/AGENTS.md).

Inherits root `AGENTS.md`, the relevant `surfaces/*/AGENTS.md`, and
`.agents/rules/`. This layer adds product specifics; any exception
to a general rule is written here with its reason. Surfaces:
web, admin, mobile, api.

Offline stance is per-product (surfaces/mobile): erp mobile is
online-first for the base host (issue #36), provisional pending a
direct khni ruling on the permanent scope; detail and provenance
in `mobile/AGENTS.md`.

Own packages: `products/erp/packages/{contracts, db}` — only erp
surfaces import them; never another product's packages. Homes and
promotion rule: `.agents/rules/30-boundaries.md`.

**Frontend pack — read before building:** [`.agents/rules/70-frontend.md`](../../.agents/rules/70-frontend.md), [headless-features skill](../../.agents/skills/headless-features/SKILL.md), patterns [ui-layers](../../docs/patterns/ui-layers.md), [shared-hooks](../../docs/patterns/shared-hooks.md), [async-combobox](../../docs/patterns/async-combobox.md), [frontend-standards](../../docs/frontend-standards.md).
