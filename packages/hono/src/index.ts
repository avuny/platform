// Value import on purpose: a type-only import is erased at emit, so
// the emitted index.d.ts would point at a hono-env declaration file that
// tsc never copies into dist - and consumers would never load the
// ContextVariableMap augmentation (requestId, user, organizationId,
// lang, logger). Keeping a real module here ships it (#304).
import "./hono-env.js"
// Public API is exactly the books-used surface (used-only audit, issue
// #18). Internal helpers (validationHook, mapErrorsToResponses) stay
// unexported from the package root.
export { createOpenAPIRouter, validationErrorResponse } from "./create-openapi-router.js"
export { logHttpRequest } from "./create-log.js"
export {
  getRequestLocale,
  resolveRequestLanguageMiddleware,
  type RequestLanguageEnv,
} from "./middlewares/request-language.js"
export { requestLogger } from "./middlewares/request-logger.js"
export { handleResult } from "./utils/handle-result.js"
export { createNotFound, createOnError, getRequestId, BEARER_AUTH, bearerAuthScheme } from "./handlers/app-handlers.js"
export { domainErrorEnvelope, successEnvelope } from "./response/envelope.js"
export {
  honoPath,
  jsonError,
  jsonOk,
  type RouteResponse,
} from "./response/route-responses.js"
