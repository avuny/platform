# surfaces/web

Web surface (all products): English/Arabic RTL from the first design
step, accessibility AA, hairline professional density, screenshots
from exact head. Product rules add or explicitly except.

Frontend standard (decisions record, books-proven patterns, named
improvements): `docs/frontend-standards.md`. Read it before building
any web surface; deviations are named and approved first.

Inherits root `AGENTS.md` and `.agents/rules/` (frontend:
`.agents/rules/70-frontend.md`). Product layers
(`products/*/AGENTS.md`, then the surface folder inside the product)
add specifics; exceptions state the general rule and reason.

## Thin host

A product web/admin app holds only: route files, root providers,
adapters, env (`.env.example` updated in the same change; client env
vars never hold secrets), and a screen only that app has (moved out
on second use). No business rules, API calls, locales, reusable
components or raw colours.

## Routing (TanStack Router)

Routes are glue: params -> navigation callbacks -> one page. No
fetching, no translation in routes. `routeTree.gen.ts` is generated,
never edited. Guards/loaders in `beforeLoad` (`ensureQueryData`),
auth guard only in the top layout, return-to URL preserved. List
state (scope/search/pagination) lives in the URL via zod
`validateSearch` from the first screen. Redirect aliases throw in
`beforeLoad`, never render-then-navigate.

## Bootstrap

Provider order: query client -> i18n -> theme -> adapters -> router.
The host owns saved language, env, token storage and session; it
configures the generated client (base URL, access token, language,
unauthorized handler) and registers i18n resources. Language change
updates `<html lang dir>`; lang/dir/theme are set pre-paint (no
flash). Access token memory-only; CSRF on mutations; platform header
on API calls. Same-origin auth shape from books (#1591),
single-flight refresh.
Read before building: headless-features skill (`.agents/skills/headless-features/SKILL.md`), patterns `docs/patterns/ui-layers.md`/`shared-hooks.md`/`async-combobox.md`/`frontend-migration.md`.
