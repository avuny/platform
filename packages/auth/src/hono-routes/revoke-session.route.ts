import { createRoute } from "@hono/zod-openapi";
import {
  BEARER_AUTH,
  getRequestId,
  globalErrorResponses,
  jsonError,
  jsonOk,
} from "@avuny/hono";
import {
  authBooleanResponseSchema,
  revokeSessionRouteParamsSchema,
} from "../contracts.js";
import { AuthErrorCode } from "../errors.js";
import type { AuthRouteDeps, AuthRouter } from "./route-deps.js";

export function registerRevokeSessionRoute(app: AuthRouter, deps: AuthRouteDeps) {
  const { service, respondError, clientIp, originGuard, requireAuth } = deps;
  const route = createRoute({
    method: "delete",
    path: "/auth/sessions/{sessionId}",
    operationId: "revokeSession",
    tags: ["auth"],
    summary: "Revoke one of the caller's sessions",
    security: [{ [BEARER_AUTH]: [] }],
    middleware: [originGuard, requireAuth] as const,
    request: { params: revokeSessionRouteParamsSchema },
    responses: {
      200: jsonOk("Revoked (or already revoked)", authBooleanResponseSchema),
      401: jsonError("Authentication required, or session not the caller's", [
        AuthErrorCode.UNAUTHENTICATED,
      ]),
      403: jsonError("Origin not allowed", [AuthErrorCode.INVALID_CREDENTIALS]),
      ...globalErrorResponses,
    },
  });

  app.openapi(route, async (c) => {
    const user = c.get("user");
    const requestId = getRequestId(c);
    const result = await service.revokeSession({
      caller: user,
      sessionId: c.req.valid("param").sessionId,
      ip: clientIp(c),
      userAgent: c.req.header("user-agent") ?? null,
      requestId,
    });
    if (!result.ok) return respondError(c, result);
    return c.json(true, 200);
  });
}
