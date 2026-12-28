# packages/hono

Shared Hono middleware, route helpers (`createOpenAPIRouter`), result
handler (`handleResult`), and request language resolution.
API: [README.md](README.md).

Single-owner package. Products depend on it; it never imports from
products. Only `@avuny/hono` is permitted to use `node:async_hooks`
(for request context and language). `handleResult` translates domain
`Result` from `@avuny/utils` to HTTP responses and OpenAPI schemas.
The route helpers (`jsonOk`, `jsonError`, `getRequestId`,
`createNotFound`, `createOnError`, `BEARER_AUTH`) exist so route files
declare facts only; the envelope switch lives in
`src/response/envelope.ts` and nowhere else.
`resolveRequestLanguageMiddleware` sets language once per request.
Inherits root `AGENTS.md` and `.agents/rules/`.
