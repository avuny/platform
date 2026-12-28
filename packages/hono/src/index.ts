import type {} from "./hono-env.js"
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
