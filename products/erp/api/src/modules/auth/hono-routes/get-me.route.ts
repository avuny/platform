import {
  AuthErrorCode,
  currentIdentityResponseSchema,
} from "@avuny/auth/contracts";
import type { AuthContextEnv, AuthRouteDeps } from "@avuny/auth/hono";
import {
  BEARER_AUTH,
  globalErrorResponses,
  jsonError,
  jsonOk,
} from "@avuny/hono";
import { createRoute, type OpenAPIHono } from "@hono/zod-openapi";
import type { Context } from "hono";

// One createRoute + handler per file (issue #174, books
// hono-routes shape cleaned). Protected like the package auth routes
// (#424): the middleware pair is built by the package deps factory in
// the mount (./index.ts) and declared here, so the OpenAPI document
// names the bearer boundary the runtime enforces. Before the cure this
// route attached requireAuth with app.use and declared no security,
// which hid it from the document and from the route guard's protected
// inventory. The Origin guard is new here, as it was for list-sessions:
// a foreign-Origin read is refused 403 (no precedence approval is
// claimed for the pair order; khni #420 8309182237), and a non-browser client
// sending no Origin is unaffected.
export function registerGetMeRoute(
  app: OpenAPIHono,
  deps: Pick<AuthRouteDeps, "originGuard" | "requireAuth">,
): void {
  const { originGuard, requireAuth } = deps;
  const route = createRoute({
    method: "get",
    path: "/auth/me",
    operationId: "getMe",
    tags: ["auth"],
    summary: "Get current signed-in identity",
    security: [{ [BEARER_AUTH]: [] }],
    middleware: [originGuard, requireAuth] as const,
    responses: {
      200: jsonOk("Current identity", currentIdentityResponseSchema),
      401: jsonError("Authentication required", [
        AuthErrorCode.UNAUTHENTICATED,
      ]),
      403: jsonError("Origin not allowed", [
        AuthErrorCode.INVALID_CREDENTIALS,
      ]),
      ...globalErrorResponses,
    },
  });

  app.openapi(route, async (c) => {
    // Named exception to the route skill's no-success-literal rule:
    // there is no service result to return, the two fields are read
    // from the proven context identity and validated by the declared
    // currentIdentityResponseSchema in the OpenAPI response.
    // Identity and session only: requireAuth also proves the security
    // version it authorised against, which is for the service that
    // needs it, not for a response body. /auth/me answers the shape it
    // always answered.
    // The shared app is untyped, so the context is narrowed to the
    // env the middleware publishes, as before the cure.
    const user = (c as Context<AuthContextEnv>).get("user");
    return c.json(
      { identityId: user.identityId, sessionId: user.sessionId },
      200,
    );
  });
}
