# products/erp/api

ERP API. Inherits books `apps/server` structure/module layout cleaned
of redundancy; deviations named in the PR that makes them. One
composition root (`src/app.ts`, runtime entry `src/index.ts`);
modules under `src/modules/<kebab-module>/` with `deps.ts` +
`hono-routes/` (one `*.route.ts` per endpoint), mounted only via
the registry in `src/modules/index.ts` (#174).
Auth comes from `@avuny/auth` — no auth logic reimplemented here.
Unit + integration tests here are critical proof (Khaled).
Inherits root, `surfaces/api/AGENTS.md`, `products/erp/AGENTS.md`,
`.agents/rules/`.
Auth-adjacent work: read `docs/plans/auth-build-plan.md` first.
