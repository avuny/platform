import { createRoute } from "@hono/zod-openapi";
import {
  BEARER_AUTH,
  globalErrorResponses,
  jsonError,
  jsonOk,
} from "@avuny/hono";
import { listSessionsResponseSchema } from "../contracts.js";
import { AuthErrorCode } from "../errors.js";
import type { AuthRouteDeps, AuthRouter } from "./route-deps.js";

// S3 account management. The session list is a display surface: it
// carries no refresh token and no hash, only what a client needs to
// recognise a device and decide to end it.
//
// #230 review B4: a page, not "all of them". `truncated` is the signal
// that older rows exist, so a client can offer more instead of showing a
// silently short list.
export function registerListSessionsRoute(app: AuthRouter, deps: AuthRouteDeps) {
  const { service, respondError, originGuard, requireAuth } = deps;
  const route = createRoute({
    method: "get",
    path: "/auth/sessions",
    operationId: "listSessions",
    tags: ["auth"],
    summary: "List the caller's sessions, live ones first",
    security: [{ [BEARER_AUTH]: [] }],
    // The one protected route that took no Origin check before #424; the
    // pair is uniform now, so a foreign-Origin read is refused like the
    // writes are. Named in the PR as a tightening, not a silent change.
    middleware: [originGuard, requireAuth] as const,
    responses: {
      200: jsonOk(
        "One page of the caller's sessions, the calling one included",
        listSessionsResponseSchema,
      ),
      401: jsonError("Authentication required", [AuthErrorCode.UNAUTHENTICATED]),
      403: jsonError("Origin not allowed", [AuthErrorCode.INVALID_CREDENTIALS]),
      ...globalErrorResponses,
    },
  });

  app.openapi(route, async (c) => {
    const user = c.get("user");
    const result = await service.listSessions(user);
    if (!result.ok) return respondError(c, result);
    return c.json({
      sessions: result.data.sessions.map((session) => ({
        id: session.id,
        platform: session.platform,
        createdAt: session.createdAt.toISOString(),
        idleExpiresAt: session.idleExpiresAt.toISOString(),
        absoluteExpiresAt: session.absoluteExpiresAt.toISOString(),
        revokedAt: session.revokedAt ? session.revokedAt.toISOString() : null,
        current: session.current,
      })),
      truncated: result.data.truncated,
    }, 200);
  });
}
