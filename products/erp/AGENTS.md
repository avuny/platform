# products/erp

ERP successor identity of books. Web + mobile + admin + api,
English/Arabic RTL from the first design step.

Inherits root `AGENTS.md`, the relevant `surfaces/*/AGENTS.md`, and
`.agents/rules/`. This layer adds product specifics; any exception
to a general rule is written here with its reason. Surfaces:
web, mobile, admin, api.

Exception: erp mobile is online-first for the base host
(issue #36), superseding the surfaces/mobile offline-first
default for erp only; detail in `mobile/AGENTS.md`.

Own packages: `products/erp/packages/{contracts, db}` — only erp
surfaces import them; never another product's packages. Homes and
promotion rule: `.agents/rules/30-boundaries.md`.
