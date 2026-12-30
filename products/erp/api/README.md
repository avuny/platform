# @avuny/erp-api

The ERP HTTP API: a Hono OpenAPI Worker (Hono router and validation from
`@avuny/hono`, routes defined with `@hono/zod-openapi`). It mounts the
auth module (`/auth/*`) and `/health`, serves `/openapi.json` and `/docs`
only when `DOCS_ENABLED=true`, and parses its environment once at startup
through `src/env.ts`, refusing to start on a missing or invalid value.

**Running it, configuring `.dev.vars`, and completing a sign-up: see the
runbook in [`../README.md`](../README.md).** This file carries only what is
specific to the API surface.

- **No server `dev` script.** `pnpm --filter @avuny/erp-api dev` is a
  TypeScript build watcher. To serve locally, run
  `npx wrangler dev --port 8787` from this directory — Wrangler is not a
  repository dependency, so `npx` fetches it. **This does not start today:**
  the entry re-exports non-handler constants and the Workers runtime rejects
  them; the runbook's step 6 records the exact error, the Wrangler versions
  reproduced and the owner of the fix.
- **Environment:** `.env.example` lists every variable with a comment.
  Required values and the four distinct purpose secrets are covered in the
  runbook, step 4.
- **Entry and composition:** `src/index.ts` is the Worker entry;
  `src/app.ts` is the composition root; modules mount through
  `src/modules/index.ts`, which refuses duplicate or non-kebab mount
  names.
- **OpenAPI snapshot:** `pnpm --filter @avuny/erp-api codegen:openapi`
  rewrites `openapi.json` from the route definitions.
- **Tests:** `pnpm --filter @avuny/erp-api test` runs vitest; the app and
  env suites need no database. The Postgres-backed suites run only when
  `DATABASE_URL` points at a migrated database — `pnpm test:postgres` at
  the repository root, which skips with a named message when
  `DATABASE_URL` is unset.
