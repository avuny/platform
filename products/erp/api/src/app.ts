import { createAuthService, type AuthDeps } from "@avuny/auth";
import { authErrorMessageKey, authErrorSchema } from "@avuny/auth/contracts";
import {
  createAuthRoutes, requireAuthFromHeader, type AuthRoutesOptions,
} from "@avuny/auth/hono";
import { createRoute, OpenAPIHono } from "@hono/zod-openapi";
import { swaggerUI } from "@hono/swagger-ui";
import { z } from "@avuny/zod";
import { translateAuthError } from "./intl/auth-messages.js";

// Composition root wiring (books apps/server cleaned: app factory
// separate from the server entry, modules mounted explicitly).
// Hono OpenAPI like books (Khaled 2026-12-22): createRoute
// definitions on OpenAPIHono, /openapi.json + /docs swagger UI.
// Named dependency: @avuny/hono migration (issue #18) brings
// createOpenAPIRouter/handleResult and books' build-time generated
// OpenAPI document (constant bytes, never built per request in the
// Worker, books #1641); until then the document is built once at
// app creation and served as a constant string.
// Auth errors carry code + stable message key; this api's intl
// layer owns en/ar catalogues and fills `msg` per request locale.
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

export function createErpApiApp(
  authDeps: AuthDeps,
  routeOptions: Omit<AuthRoutesOptions, "translateError"> = {},
) {
  const auth = createAuthService(authDeps);
  const app = new OpenAPIHono();
  app.route(
    "/",
    createAuthRoutes(auth, { translateError: translateAuthError, ...routeOptions }),
  );
  app.openapi(meRoute, async (c) => {
    const result = await requireAuthFromHeader(
      auth,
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
  app.get("/health", (c) => c.json({ ok: true }));

  // OpenAPI docs (books pattern): document built once here, served
  // as constant bytes; /docs is swagger UI over it.
  const openApiDocument = JSON.stringify(
    app.getOpenAPI31Document({
      openapi: "3.1.0",
      info: { title: "Avuny ERP API", version: "0.0.0" },
    }),
  );
  app.get("/openapi.json", (c) =>
    c.body(openApiDocument, 200, { "content-type": "application/json" }),
  );
  app.get("/docs", swaggerUI({ url: "/openapi.json" }));
  return { app, auth };
}
