import { validationErrorResponse } from "@avuny/hono";
import { createRoute } from "@hono/zod-openapi";
import { getCookie } from "hono/cookie";
import { refreshRequestSchema, sessionTokensSchema } from "../contracts.js";
import { REFRESH_COOKIE } from "../cookies.js";
import { AuthErrorCode } from "../errors.js";
import { errorResponse, type AuthRouteDeps, type AuthRouter } from "./route-deps.js";

const refreshRoute = createRoute({
  method: "post",
  path: "/auth/refresh",
  operationId: "refreshToken",
  tags: ["auth"],
  summary: "Rotate refresh token and obtain new access token",
  request: {
    body: { content: { "application/json": { schema: refreshRequestSchema } } },
  },
  responses: {
    200: {
      description: "Token refreshed successfully",
      content: { "application/json": { schema: sessionTokensSchema } },
    },
    401: errorResponse("Refresh token invalid, expired, or reused"),
    403: errorResponse("Missing required security header for web refresh"),
    ...validationErrorResponse,
  },
});

export function registerRefreshRoute(app: AuthRouter, deps: AuthRouteDeps) {
  const { service, errorBody, respondError, setRefreshCookie, clientIp, originRefused, platformFor } = deps;
  app.openapi(refreshRoute, async (c) => {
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
    // Books D5: web cookie refresh requires the X-Requested-With
    // header (CSRF defence for the cookie path). A cookie in the
    // request makes this a cookie-path refresh whatever the client
    // claims, so the check cannot be skipped by claiming mobile.
    if (platform === "web" && c.req.header("x-requested-with") !== "XMLHttpRequest") {
      return c.json(
        errorBody(
          AuthErrorCode.INVALID_CREDENTIALS,
          c.req.header("accept-language") ?? null,
        ),
        403,
      );
    }
    const cookieToken = getCookie(c, REFRESH_COOKIE);
    const parsed = { success: true as const, data: c.req.valid("json") };
    const token =
      platform === "web"
        ? (cookieToken ?? (parsed.success ? parsed.data.refreshToken : undefined))
        : ((parsed.success ? parsed.data.refreshToken : undefined) ?? cookieToken);
    if (!token) {
      return c.json(
        errorBody(
          AuthErrorCode.REFRESH_TOKEN_INVALID,
          c.req.header("accept-language") ?? null,
        ),
        401,
      );
    }
    const result = await service.refresh({
      refreshToken: token,
      ip: clientIp(c),
      userAgent: c.req.header("user-agent") ?? null,
      requestId: c.req.header("x-request-id") ?? null,
    });
    // Same rule as sign-in, keyed on the resolved platform rather than
    // on whether a cookie happened to arrive: a web request never gets a
    // refresh token in a body, so an Origin-bearing request that presents
    // a body token still leaves with a cookie (plan 4.6).
    if (result.ok && platform === "web") {
      setRefreshCookie(c, result.data.refreshToken);
      const body = { ...result.data, refreshToken: undefined };
      return c.json(body, 200);
    }
    if (result.ok) return c.json(result.data, 200);
    return respondError(c, result);
  });
}
