# @avuny/hono migration prep (issue #18)

Prep branch only — not a package yet. Coordinator assignment 2026-12-22
07:30 EET (Fleet Sync #6 comment 7938363955): characterisation tests +
used-only audit while PR #24 (@avuny/i18n) awaits 033 review. The
migration PR is built on this branch once the workspace dependencies
land; this file is deleted or folded into the package README then.

Sources: books `main` @ `a5915c8fb0df00975483138aba51c1e7e4ea9025`,
platform `dev` @ `d12bf010d6eb2780c0e4705581bd1430a317c0b5`
(prep rebased onto it 2026-12-22 after PR #24 merged).

## Used-only audit (books consumers, outside packages/hono)

Method: every `import { … } from "@avuny/hono…"` in books `.ts`/`.tsx`
outside `packages/hono` (789 import statements, all from the bare
`@avuny/hono` specifier; the `./request-language` subpath export has
zero consumers and its target file does not exist in books).

| Symbol | Import sites | Verdict |
| --- | ---: | --- |
| `createOpenAPIRouter` | 784 | keep |
| `handleResult` | 650 | keep |
| `getRequestLocale` | 619 | keep |
| `logHttpRequest` | 3 | keep |
| `requestLogger` | 2 | keep |
| `resolveRequestLanguageMiddleware` | 2 | keep |
| `validationErrorResponse` | 1 | keep |

Everything else declared in books `packages/hono/src` has zero external
consumers:

- Dead modules, abandon whole: `utils/createApi.ts` (`createApi`,
  `response`, `ApiResponse`, `HttpStatus`), `utils/get-context.ts`
  (`getContext`), `utils/parse-query/` (`parseQuery` + 16 type guards).
  This also removes the `qs` dependency question (nothing kept imports
  it) and three of the four non-kebab filenames.
- Not exported from `index.ts`, used only by their own tests, abandon
  unless coordinator names them the intended successor:
  `result/error-map.ts` + `result/handle-result.ts`
  (`defineErrorMap`, `domainErrorResponses`, `createResultHandler`,
  `ErrorMap`, `DomainErrorMeta`, `Translate`). Proposed default:
  abandon per migrate-only-used rule; `handleResult` +
  `mapErrorsToResponses` is the used surface.
- Internal helpers of kept code, keep unexported: `validationHook`
  (default hook inside `createOpenAPIRouter`), `mapErrorsToResponses`
  (used by books `handle-result.spec.ts` only — keep as internal or
  export only if a platform consumer appears; its characterisation
  cases move with the spec).
- `installRequestLanguage`: zero consumers of the hono export (books
  apps define their own same-named function). Proposed default:
  abandon; zod locale wiring is re-decided when erp/api lands.
- `RequestLanguageEnv`: type in the kept middleware signature; keep
  exported as a type so consumers can type their env.

Kept file set (renamed kebab-case where needed):
`index.ts`, `create-log.ts`, `create-openapi-router.ts`,
`hono-env.d.ts`, `middlewares/index.ts`,
`middlewares/request-language.ts`, `middlewares/request-logger.ts`,
`utils/handle-result.ts` (books `utils/handleResult.ts`).
Books tests carried: `handle-result.spec.ts` (505 lines, covers
`handleResult`/`mapErrorsToResponses` incl. unmapped-code guard).
Abandoned: `dummy.test.ts`, `result/handle-result.test.ts`.

## Dependency blockers (why the package cannot compile yet)

Kept code imports `@avuny/utils` (Result, resultToSuccessResponse,
ResultMeta), `@avuny/logger` (logger, Logger), `@avuny/i18n`
(defaultLocale, resolveLocale, Locale), `@avuny/contracts/errors`
(apiValidationErrorSchema, ApiValidationError, ApiValidationIssue),
`@avuny/zod` (z, installZodLocaleResolver), `hono`,
`@hono/zod-openapi`. No stubs, no inversion (coordinator ruling
2026-12-22 02:00 EET).

Dependency state re-audited 2026-12-22 09:20 EET against live heads:

- `@avuny/i18n`: landed on dev `d12bf01` (PR #24 merged `0c2b69b3`);
  exports `defaultLocale`, `resolveLocale`, `Locale`. Satisfied.
- `@avuny/zod`: landed; exports `z`, `installZodLocaleResolver`.
  Satisfied.
- `@avuny/utils`: PR #22 head `422969fcfadbc0dcbba86b1ad50ab393b179bdee`,
  verify success exact head, first in 033's review queue
  (coordinator 09:02 EET, Fleet Sync #6 comment 7940647386). Its
  barrel exports every symbol kept hono code and the carried spec
  need: `Result`, `resultToSuccessResponse`, `ResultMeta`,
  `ClientErrorStatusCode`, `ok`, `fail`. Satisfied once merged;
  no symbol gap found, so no request to 037.
- `@avuny/logger`: not on dev; 037 prep branch pushed `4f8c3cd`
  (#28), gated on the utils merge. Hono needs `logger`, `Logger`.
- `@avuny/contracts/errors`: not on dev (`packages/contracts` is
  still the placeholder package, no `./errors` subpath); ownership
  037 after logger.

So the compile gate is now exactly: utils merge (033), then logger
and contracts/errors (037). The migration PR is built in the same
cycle the last of those lands; nothing else blocks drafting it.

## Characterisation tests

`src/characterisation.test.ts` on this branch pins the kept surface
that books tests do not cover: request-language middleware +
`getRequestLocale` (default outside request, ar inside, context var),
`requestLogger` request-id echo/generation, `validationErrorResponse`
422 shape. It cannot run until the package and its workspace deps
exist; first run is on the migration branch, exact head, before any
cleanup beyond the abandonments named above. Books' own
`handle-result.spec.ts` is carried unchanged apart from the
`handleResult.ts` → `handle-result.ts` import path.

Not proven by this prep: any test run (no runnable package yet),
turbo/cache behaviour, declaration emit for the kept exports.
