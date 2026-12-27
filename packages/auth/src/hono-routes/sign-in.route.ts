import { validationErrorResponse } from "@avuny/hono";
import { createRoute } from "@hono/zod-openapi";
import { signInRequestSchema, sessionTokensSchema } from "../contracts.js";
import { AuthErrorCode } from "../errors.js";
import { errorResponse, type AuthRouteDeps, type AuthRouter } from "./route-deps.js";

const signInRoute = createRoute({
  method: "post",
  path: "/auth/sign-in",
  operationId: "signIn",
  tags: ["auth"],
  summary: "Sign in with any identifier and password",
  request: {
    body: { content: { "application/json": { schema: signInRequestSchema } } },
  },
  responses: {
    200: {
      description: "Sign-in successful",
      content: { "application/json": { schema: sessionTokensSchema } },
    },
    401: errorResponse("Invalid credentials"),
    403: errorResponse("Account suspended"),
    429: errorResponse("Too many attempts"),
    ...validationErrorResponse,
  },
});

export function registerSignInRoute(app: AuthRouter, deps: AuthRouteDeps) {
  const { service, errorBody, respondError, setRefreshCookie, clientIp, originRefused, platformFor } = deps;
  app.openapi(signInRoute, async (c) => {
    const parsed = { success: true as const, data: c.req.valid("json") };
    // Plan 4.6: a write that sets an auth cookie checks its Origin.
    if (originRefused(c)) {
      return c.json(
        errorBody(
          AuthErrorCode.INVALID_CREDENTIALS,
          c.req.header("accept-language") ?? null,
        ),
        403,
      );
    }
    const platform = platformFor(c);
    const result = await service.signIn({
      ...parsed.data,
      platform,
      ip: clientIp(c),
      userAgent: c.req.header("user-agent") ?? null,
      requestId: c.req.header("x-request-id") ?? null,
    });
    if (result.ok && platform === "web") {
      setRefreshCookie(c, result.data.refreshToken);
      const body = { ...result.data, refreshToken: undefined };
      return c.json(body, 200);
    }
    if (result.ok) return c.json(result.data, 200);
    return respondError(c, result);
  });
}
