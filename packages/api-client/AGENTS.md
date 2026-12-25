# packages/api-client

Universal headless api-client kit (issue #50). Generated clients are
Orval output committed per product surface, never hand-written and
never edited here; this package owns only the shared logic around
them: fetch mutator, `messageKey` error parsing, and the form /
cursor / list-state / boundary hooks as they land.

- No markup, no theme values, no router imports: web-ui/mobile-ui
  own rendering, hosts own navigation and inject base URL, token
  provider and locale.
- Errors carry stable `code` + `messageKey` only (D-0004):
  translations live in i18n/intl, never in this package.
- Fetch mutator is the named divergence from books' axios mutator
  (coordinator ruling on #6, 2026-12-23): one mutator serves web
  and React Native hosts.
- Only a surface's `*-api.ts` wrappers import its generated client;
  screens consume normalized values.
- Pure entries (`./form-errors`, `./list-state-core`,
  `./list-state-schema`, issue #116; `./cursor-core`, issue #127;
  `./boundary-core`, issue #152)
  import no React/RHF/router; hooks/component (`./form`,
  `./list-state`, `./cursor`, `./boundary`) wrap them and re-export. Zod
  only via `@avuny/zod`; URL list-state parsing never throws —
  invalid params fall back to defaults.

Inherits root `AGENTS.md` and `.agents/rules/`.

**Frontend pack — read before building:** [`.agents/rules/70-frontend.md`](../../.agents/rules/70-frontend.md), [headless-features skill](../../.agents/skills/headless-features/SKILL.md), patterns [ui-layers](../../docs/patterns/ui-layers.md), [shared-hooks](../../docs/patterns/shared-hooks.md), [async-combobox](../../docs/patterns/async-combobox.md), [frontend-standards](../../docs/frontend-standards.md).
