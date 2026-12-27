import { createRoute } from "@hono/zod-openapi";
import { z } from "@avuny/zod";
import { AuthErrorCode } from "../errors.js";
import { errorResponse, type AuthRouteDeps, type AuthRouter } from "./route-deps.js";

const revokeSessionRoute = createRoute({
  method: "delete",
  path: "/auth/sessions/{sessionId}",
  operationId: "revokeSession",
  tags: ["auth"],
  summary: "Revoke one of the caller's sessions",
  request: { params: z.object({ sessionId: z.string() }) },
  responses: {
    200: {
      description: "Revoked (or already revoked)",
      content: { "application/json": { schema: z.boolean() } },
    },
    401: errorResponse("Authentication required, or session not the caller's"),
    403: errorResponse("Origin not allowed"),
  },
});

export function registerRevokeSessionRoute(app: AuthRouter, deps: AuthRouteDeps) {
  const { service, errorBody, respondError, clientIp, originRefused } = deps;
  app.openapi(revokeSessionRoute, async (c) => {
    // A write that can end a session checks its Origin, like the writes
    // that set or delete the refresh cookie.
    if (originRefused(c)) {
      return c.json(
        errorBody(
          AuthErrorCode.INVALID_CREDENTIALS,
          c.req.header("accept-language") ?? null,
        ),
        403,
      );
    }
    const result = await service.revokeSession({
      accessToken: (c.req.header("authorization") ?? "").replace(/^Bearer /, "").trim(),
      sessionId: c.req.valid("param").sessionId,
      ip: clientIp(c),
      userAgent: c.req.header("user-agent") ?? null,
      requestId: c.req.header("x-request-id") ?? null,
    });
    if (!result.ok) return respondError(c, result);
    return c.json(true, 200);
  });
}
