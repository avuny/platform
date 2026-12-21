# packages/zod

Single source of truth for Zod and locale-aware validation helpers.
Import `z` only from `@avuny/zod`; never import `zod` directly.
API and import rules: [README.md](README.md). Locale ownership:
[docs/decisions/D-0002](../../docs/decisions/D-0002-zod-locale-ownership.md).

Single-owner package. Products depend on it; it never imports from
products. Changes are their own PR with all consumers green.
Inherits root `AGENTS.md` and `.agents/rules/`.
