# @avuny/web-ui

Web components/blocks migrated used-only from books `packages/ui`
(issue #35; audit on the issue) and theme role names
(`bg-primary`, `text-foreground`), no values. Each app injects
values in its own `global.css`; runtime user themes swap CSS
variables; AA contrast validation before offering choices.

Ported on `bot-030/35-ui-base`; see `MIGRATION.md` for the
file-by-file divergences. Host `global.css` order: tailwindcss,
tw-animate-css, shadcn/tailwind.css, fonts, `@avuny/web-ui/theme.css`,
then the app palette values.
