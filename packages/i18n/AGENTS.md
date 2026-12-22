# packages/i18n

Single source of truth for supported locales: locale types, labels,
default locale, text direction (LTR/RTL), and `resolveLocale`.
API: [README.md](README.md).

Single-owner package. Products and universal packages depend on it;
it imports from no product and no other `@avuny/*` package.
Changes are their own PR with all consumers green.
Inherits root `AGENTS.md` and `.agents/rules/`.
