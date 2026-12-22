# @avuny/hono

Shared Hono middleware, OpenAPI router factory, result handler and
request language resolution, migrated from books `packages/hono`
(issue #18). Public API is the package root export only:
`createOpenAPIRouter`, `handleResult`, `getRequestLocale`,
`logHttpRequest`, `requestLogger`,
`resolveRequestLanguageMiddleware`, `validationErrorResponse`
(plus the `RequestLanguageEnv` type).

Only books-used exports migrated (used-only audit on issue #18);
unused modules (`createApi`, `getContext`, `parseQuery`, the
unexported `result/*` handler, `installRequestLanguage`) were
abandoned as named divergences in the migration PR. Server-only:
request language uses `node:async_hooks`.

Who may import: any product surface or universal package. This
package imports `@avuny/contracts`, `@avuny/i18n`, `@avuny/logger`,
`@avuny/utils` and `@avuny/zod`, never product code.
