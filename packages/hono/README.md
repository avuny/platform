# @avuny/hono

Shared Hono middleware, OpenAPI router factory, result handler and
request language resolution, migrated from books `packages/hono`
(issue #18). Public API is the package root export only:
`createOpenAPIRouter`, `handleResult`, `getRequestLocale`,
`logHttpRequest`, `requestLogger`,
`resolveRequestLanguageMiddleware`, `validationErrorResponse`,
`jsonOk`, `jsonError`, `honoPath`, `successEnvelope`,
`domainErrorEnvelope`, `getRequestId`, `createNotFound`,
`createOnError`, `BEARER_AUTH`, `bearerAuthScheme`
(plus the `RouteResponse` and `RequestLanguageEnv` types).

Only books-used exports migrated (used-only audit on issue #18);
unused modules (`createApi`, `getContext`, `parseQuery`, the
unexported `result/*` handler, `installRequestLanguage`) were
abandoned as named divergences in the migration PR. Server-only:
request language uses `node:async_hooks`.

Who may import: any product surface or universal package. This
package imports `@avuny/contracts`, `@avuny/i18n`, `@avuny/logger`,
`@avuny/utils` and `@avuny/zod`, never product code.

## Route helpers

The route convention keeps response declaration and request plumbing in
this package, so a route file holds the route's facts and nothing else.
The written checklist lands in PR-0 of the route migration (the skill at
`.agents/skills/api-hono-routes/SKILL.md`), a separate PR; this package is
where the helpers it names live.

- `jsonOk(description, schema)` / `jsonError(description, codes)` build
  an OpenAPI response object. `jsonError`'s `codes` is the domain-error
  enum for that status, so the generated client narrows per status
  instead of accepting every code everywhere.
- `successEnvelope(schema)` and `domainErrorEnvelope(schema)` are the
  single place the response envelope is decided. `successEnvelope` is
  identity today: it returns the schema it is given, because the success
  body is still the bare route body. `domainErrorEnvelope` is not
  identity: it builds the domain-error response schema through
  `createDomainErrorResponseSchema(codes)`, so `{type: "domain",
  success: false, code, message}` and the per-status code enum come from
  one place. Whether the success body grows an envelope is parked as
  decision P-1, and switching it is one edit here rather than an audit of
  every route.
- `getRequestId(c)` returns the id `requestLogger` published on the
  context (`c.set("requestId", ...)`, after validating the inbound
  header), and `null` when nothing published one. Never read the
  `x-request-id` header directly: the header is unvalidated and would
  disagree with the log line for the same request.
- `createNotFound()` / `createOnError()` are the app-level JSON 404 and
  500 handlers. The 500 goes through `logHttpRequest`, which is the only
  logging path for a request, so a thrown error leaves exactly one
  record carrying the request id.
- `BEARER_AUTH` names the security scheme routes declare;
  `bearerAuthScheme()` is the same scheme for the OpenAPI document.
  One name, so a route cannot declare a scheme the document lacks.
- `honoPath("/auth/sessions/{sessionId}")` gives
  `"/auth/sessions/:sessionId"`, for the Hono registration of a route
  whose OpenAPI template uses braces.

