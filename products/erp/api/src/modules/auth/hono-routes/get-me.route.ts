import { authErrorSchema } from "@avuny/auth/contracts";
import { createRoute, type OpenAPIHono } from "@hono/zod-openapi";
import type { Context } from "hono";
import { z } from "@avuny/zod";
import type { AuthModuleDeps } from "../deps.js";
import {
  createRequireAuth,
  type AuthContextEnv,
} from "../require-auth.middleware.js";

// One createRoute + handler per file (issue #174, books
// hono-routes shape cleaned). Behaviour unchanged from the former
// inline mount in src/app.ts: same path, operationId, schemas and
// error envelope, so the OpenAPI snapshot stays byte-identical.
const meRoute = createRoute({
  method: "get",
  path: "/auth/me",
  operationId: "getMe",
  tags: ["auth"],
  summary: "Get current signed-in identity",
  responses: {
    200: {
      description: "Current identity",
      content: {
        "application/json": {
          schema: z.object({ identityId: z.string(), sessionId: z.string() }),
        },
      },
    },
    401: {
      description: "Authentication required",
      content: { "application/json": { schema: authErrorSchema } },
    },
  },
});

export function registerGetMeRoute(
  app: OpenAPIHono,
  deps: Pick<AuthModuleDeps, "auth">,
): void {
  // Auth is checked once, in route middleware (#174); the handler
  // only reads the typed context user the middleware proved.
  app.use("/auth/me", createRequireAuth(deps));
  app.openapi(meRoute, async (c) => {
    const user = (c as Context<AuthContextEnv>).get("user");
    return c.json(user, 200);
  });
}
