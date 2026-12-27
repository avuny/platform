import { createRoute } from "@hono/zod-openapi";
import { z } from "@avuny/zod";
import { deleteRefreshTokenCookie } from "../cookies.js";
import { AuthErrorCode } from "../errors.js";
import { errorResponse, type AuthRouteDeps, type AuthRouter } from "./route-deps.js";

const signOutAllRoute = createRoute({
  method: "post",
  path: "/auth/sessions/sign-out-all",
  operationId: "signOutAll",
  tags: ["auth"],
  summary: "Revoke every session of the caller, including this one",
  responses: {
    200: {
      description: "How many sessions were ended",
      content: {
        "application/json": { schema: z.object({ revoked: z.number().int() }) },
      },
    },
    401: errorResponse("Authentication required"),
    403: errorResponse("Origin not allowed"),
  },
});

export function registerSignOutAllRoute(app: AuthRouter, deps: AuthRouteDeps) {
  const { service, options, errorBody, respondError, clientIp, originRefused } = deps;
  app.openapi(signOutAllRoute, async (c) => {
    if (originRefused(c)) {
      return c.json(
        errorBody(
          AuthErrorCode.INVALID_CREDENTIALS,
          c.req.header("accept-language") ?? null,
        ),
        403,
      );
    }
    const result = await service.signOutAllSessions({
      accessToken: (c.req.header("authorization") ?? "").replace(/^Bearer /, "").trim(),
      ip: clientIp(c),
      userAgent: c.req.header("user-agent") ?? null,
      requestId: c.req.header("x-request-id") ?? null,
    });
    if (!result.ok) return respondError(c, result);
    deleteRefreshTokenCookie(c, options);
    return c.json(result.data, 200);
  });
}
