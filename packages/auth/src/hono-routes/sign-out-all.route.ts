import { createRoute } from "@hono/zod-openapi";
import {
  BEARER_AUTH,
  getRequestId,
  globalErrorResponses,
  jsonError,
  jsonOk,
} from "@avuny/hono";
import { signOutAllResponseSchema } from "../contracts.js";
import { deleteRefreshTokenCookie } from "../cookies.js";
import { AuthErrorCode } from "../errors.js";
import type { AuthRouteDeps, AuthRouter } from "./route-deps.js";

export function registerSignOutAllRoute(app: AuthRouter, deps: AuthRouteDeps) {
  const { service, options, respondError, clientIp, originGuard, requireAuth } = deps;
  const route = createRoute({
    method: "post",
    path: "/auth/sessions/sign-out-all",
    operationId: "signOutAll",
    tags: ["auth"],
    summary: "Revoke every session of the caller, including this one",
    security: [{ [BEARER_AUTH]: [] }],
    middleware: [originGuard, requireAuth] as const,
    responses: {
      200: jsonOk("How many sessions were ended", signOutAllResponseSchema),
      401: jsonError("Authentication required", [AuthErrorCode.UNAUTHENTICATED]),
      403: jsonError("Origin not allowed", [AuthErrorCode.INVALID_CREDENTIALS]),
      ...globalErrorResponses,
    },
  });

  app.openapi(route, async (c) => {
    const user = c.get("user");
    const requestId = getRequestId(c);
    const result = await service.signOutAllSessions({
      caller: user,
      ip: clientIp(c),
      userAgent: c.req.header("user-agent") ?? null,
      requestId,
    });
    if (!result.ok) return respondError(c, result);
    deleteRefreshTokenCookie(c, options);
    return c.json(result.data, 200);
  });
}
