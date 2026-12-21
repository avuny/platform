# packages/lint-config

Shared ESLint flat config: boundary bans (no cross-product imports) and raw-value bans (hex/px/fontSize outside theme files).

Single-owner package. Products depend on it; it never imports from
products. Changes are their own PR with all consumers green.
Inherits root `AGENTS.md` and `.agents/rules/`.
