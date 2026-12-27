import { createRoute } from "@hono/zod-openapi";
import { z } from "@avuny/zod";
import { errorResponse, type AuthRouteDeps, type AuthRouter } from "./route-deps.js";

// S3 account management. The session list is a display surface: it
// carries no refresh token and no hash, only what a client needs to
// recognise a device and decide to end it.
const sessionSummarySchema = z.object({
  id: z.string(),
  platform: z.string(),
  createdAt: z.string(),
  idleExpiresAt: z.string(),
  absoluteExpiresAt: z.string(),
  revokedAt: z.string().nullable(),
  current: z.boolean(),
});

// #230 review B4: a page, not "all of them". `truncated` is the signal
// that older rows exist, so a client can offer more instead of showing a
// silently short list.
const sessionListSchema = z.object({
  sessions: z.array(sessionSummarySchema),
  truncated: z.boolean(),
});

const listSessionsRoute = createRoute({
  method: "get",
  path: "/auth/sessions",
  operationId: "listSessions",
  tags: ["auth"],
  summary: "List the caller's sessions, live ones first",
  responses: {
    200: {
      description: "One page of the caller's sessions, the calling one included",
      content: { "application/json": { schema: sessionListSchema } },
    },
    401: errorResponse("Authentication required"),
  },
});

export function registerListSessionsRoute(app: AuthRouter, deps: AuthRouteDeps) {
  const { service, respondError } = deps;
  app.openapi(listSessionsRoute, async (c) => {
    const bearer = (c.req.header("authorization") ?? "").replace(/^Bearer /, "").trim();
    const result = await service.listSessions(bearer);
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
