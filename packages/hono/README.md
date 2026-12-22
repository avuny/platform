# @avuny/hono

Shared Hono middleware, OpenAPI router factory, result handler and
request language resolution, migrated from books `packages/hono`
(issue #18). Public API is the package root export only:
`createOpenAPIRouter`, `handleResult`, `getRequestLocale`,
`logHttpRequest`, `requestLogger`,
`resolveRequestLanguageMiddleware`, `validationErrorResponse`.

Only books-used exports migrated; unused modules were abandoned as
named divergences in the migration PR (see `MIGRATION-PREP.md` until
it is folded in). Server-only: request language uses
`node:async_hooks`.

Who may import: any product surface or universal package. This
package imports `@avuny/contracts`, `@avuny/i18n`, `@avuny/logger`,
`@avuny/utils` and `@avuny/zod`, never product code.
