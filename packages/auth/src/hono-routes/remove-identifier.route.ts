import { createRoute } from "@hono/zod-openapi";
import { getRequestId, globalErrorResponses, jsonError, jsonOk } from "@avuny/hono";
import {
  apiValidationErrorSchema,
  removeIdentifierHeadersSchema,
  removeIdentifierParamsSchema,
  removeIdentifierResponseSchema,
} from "../contracts.js";
import { AuthErrorCode } from "../errors.js";
import { bearerToken, type AccountRouteDeps, type AuthRouter } from "./route-deps.js";

// S3 criterion: "sensitive actions refused without fresh re-auth", and "the
// last sign-in method cannot be removed" (issue #12).
//
// Two credentials are required and they are different credentials. The bearer
// token says who is calling; the re-authentication proof in `x-reauth-proof`
// says the caller proved themselves recently, and it is bound to this identity
// and to this session, so a proof earned on one device cannot be spent from
// another. Removing the only verified sign-in method would lock the owner out,
// so it is refused with its own code rather than reported as a success.
const removeIdentifierRoute = createRoute({
  method: "delete",
  path: "/auth/identifiers/{identifierId}",
  operationId: "removeIdentifier",
  tags: ["auth"],
  summary: "Remove a sign-in method, behind a fresh re-authentication proof",
  request: {
    params: removeIdentifierParamsSchema,
    // A proof is a credential, so it travels in a header and never in a body a
    // proxy or an access log records.
    headers: removeIdentifierHeadersSchema,
  },
  responses: {
    200: jsonOk("Removed", removeIdentifierResponseSchema),
    400: jsonError("The re-authentication proof is not usable", [
      AuthErrorCode.VERIFICATION_TOKEN_INVALID,
    ]),
    401: jsonError("Authentication required", [AuthErrorCode.UNAUTHENTICATED]),
    403: jsonError("Origin not allowed", [AuthErrorCode.INVALID_CREDENTIALS]),
    422: jsonError(
      "Refused: the last sign-in method, or an identifier that is not yours",
      [AuthErrorCode.LAST_IDENTIFIER, AuthErrorCode.VALIDATION_ERROR],
      apiValidationErrorSchema,
    ),
    ...globalErrorResponses,
  },
});

export function registerRemoveIdentifierRoute(app: AuthRouter, deps: AccountRouteDeps) {
  app.openapi(removeIdentifierRoute, async (c) => {
    if (deps.originRefused(c)) {
      return c.json(
        deps.errorBody(
          AuthErrorCode.INVALID_CREDENTIALS,
          c.req.header("accept-language") ?? null,
        ),
        403,
      );
    }
    const params = c.req.valid("param");
    // The validated id the request logger published, never the raw header.
    const requestId = getRequestId(c);
    const headers = c.req.valid("header");
    const result = await deps.identifiers.removeIdentifier({
      // One bearer parser for both authenticated routes: the loose copy here
      // accepted any seven characters before the token (dual 6559745801).
      accessToken: bearerToken(c.req.header("authorization")),
      identifierId: params.identifierId,
      reauthProof: headers["x-reauth-proof"],
      ip: deps.clientIp(c),
      userAgent: c.req.header("user-agent") ?? null,
      requestId,
    });
    if (!result.ok) return deps.respondError(c, result);
    return c.json(result.data, 200);
  });
}
