# products/erp

ERP successor identity of books. Web + admin + mobile + api, English/Arabic RTL from the first design step. Mobile base approved 2026-12-22 (032 lane); online-first stance.

Inherits root `AGENTS.md`, the relevant `surfaces/*/AGENTS.md`, and
`.agents/rules/`. This layer adds product specifics; any exception
to a general rule is written here with its reason. Surfaces:
web, admin, mobile, api.

Own packages: `products/erp/packages/{contracts, db}` — only erp
surfaces import them; never another product's packages. Homes and
promotion rule: `.agents/rules/30-boundaries.md`.

No application code yet — empty structure scaffold.
