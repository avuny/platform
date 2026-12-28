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
- `successEnvelope(schema)` and `domainErrorEnvelope(codes)` are the
  single place the response envelope is decided. `successEnvelope` is
  identity today: it returns the schema it is given, because the success
  body is still the bare route body. `domainErrorEnvelope` builds the
  error body the platform actually returns, `{error, messageKey, msg}`
  (the shape `packages/auth` answers with and `respondError` builds),
  with `error` narrowed to the codes that status can answer with. Books'
  `{type, success, code, message}` is not declared anywhere: an
  OpenAPI declaration that disagrees with the runtime body is worse than
  no narrowing at all. The books shape arrives with the envelope ruling
  (P-1), in that one function, and not before.
- `getRequestId(c)` returns the id `requestLogger` published on the
  context (`c.set("requestId", ...)`, after validating the inbound
  header), and `null` when nothing published one. Never read the
  `x-request-id` header directly: the header is unvalidated and would
  disagree with the log line for the same request.
- `createNotFound()` / `createOnError()` are the app-level JSON 404 and
  500 handlers. The 500 logs through `logHttpRequest` and carries the
  effective request id. With `requestLogger` mounted there are **two**
  records for a thrown error, by design: `request failed` from the
  handler, carrying the error's class, its code and its call frames, and
  the middleware's `request completed` line for the same request at
  error level. Neither carries the exception message.
- `BEARER_AUTH` names the security scheme routes declare;
  `bearerAuthScheme()` is the same scheme for the OpenAPI document.
  One name, so a route cannot declare a scheme the document lacks.
- `honoPath("/auth/sessions/{sessionId}")` gives
  `"/auth/sessions/:sessionId"`, for the Hono registration of a route
  whose OpenAPI template uses braces.

## Known limits of the route guard

The guard (`tests/route-conventions.mjs`) catches the shape an author writes
without reading the rule: an inline `z.object`, a status declared by hand, a
missing or misplaced `...globalErrorResponses`, a raw `x-request-id` read, a
shared `app.use`, and a `requestId` whose value did not come from
`getRequestId(c)`.

It is not a type checker, and it does not try to survive someone determined
to get past it. Named limits, in the order they were found:

- a value threaded through a function call (`audit(withId(supplied))`);
- a name bound at runtime;
- executable code inside a template literal's `${...}`;
- nested destructuring (`[[rid]] = [[...]]`);
- the `stack` string is untrusted and unbounded: the frames below the header
  line are kept for diagnosis, so a frame's file path or function name is
  whatever the runtime produced, and a module path chosen by an attacker is
  logged as-is;
- a secret placed inside a `name` or `code` that is itself identifier-shaped:
  the 500 handler logs only identifier-safe, length-capped values, which
  keeps a newline or a blob out of the log line, but it cannot tell a
  secret from a legitimate code - the exception *message* is the field
  that is never logged at all;
- the rare assignment operators (`^=`, `**=`, `<<=`, `>>=`, `>>>=`) and
  bitwise property assignment, which the sink scan does not enumerate -
  no author writes `rid ^= ...` on a request id by accident, and adding
  them to the scan would still leave the next operator to find.

The line is deliberate: **the guard catches the accidental shape, review
catches the deliberate one.** An author who wants to defeat a source scanner
can also edit the scanner or the allowlist, so the next escalation for the
list above is a TypeScript AST pass with its own review, not another regex.
