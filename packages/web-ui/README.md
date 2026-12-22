# @avuny/web-ui

Web components/blocks migrated used-only from books `packages/ui`
(issue #35; audit on the issue) and theme role names
(`bg-primary`, `text-foreground`), no values. Each app injects
values in its own `global.css`; runtime user themes swap CSS
variables; AA contrast validation before offering choices.

Migration in progress on `bot-030/35-ui-base`; placeholder scripts
until the port lands in the same PR.
