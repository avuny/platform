import { authErrorMessageKey, authErrorSchema } from "@avuny/auth/contracts";
import { requireAuthFromHeader } from "@avuny/auth/hono";
import { createRoute, type OpenAPIHono } from "@hono/zod-openapi";
import { z } from "@avuny/zod";
import type { AuthModuleDeps } from "../deps.js";
import { translateAuthError } from "../../../intl/auth-messages.js";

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
  app.openapi(meRoute, async (c) => {
    const result = await requireAuthFromHeader(
      deps.auth,
      c.req.header("authorization"),
    );
    if (!result.ok) {
      return c.json(
        {
          error: result.error,
          messageKey: authErrorMessageKey[result.error],
          msg: translateAuthError(
            result.error,
            c.req.header("accept-language") ?? null,
          ),
        },
        401,
      );
    }
    return c.json(result.data, 200);
  });
}
