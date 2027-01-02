import { createRoute } from "@hono/zod-openapi";
import {
  BEARER_AUTH,
  getRequestId,
  globalErrorResponses,
  jsonError,
  jsonOk,
} from "@avuny/hono";
import { getCookie } from "hono/cookie";
import { authBooleanResponseSchema } from "../contracts.js";
import { deleteRefreshTokenCookie, REFRESH_COOKIE } from "../cookies.js";
import { AuthErrorCode } from "../errors.js";
import type { AuthRouteDeps, AuthRouter } from "./route-deps.js";
import type { AuthenticatedUser } from "./middleware.js";

export function registerSignOutRoute(app: AuthRouter, deps: AuthRouteDeps) {
  const { service, options, errorBody, respondError, clientIp, originGuard, optionalAuth } = deps;
  const route = createRoute({
    method: "post",
    path: "/auth/sign-out",
    operationId: "signOut",
    tags: ["auth"],
    summary: "Sign out and revoke the current session",
    // The bearer is declared because it is the credential that proves the
    // caller; the refresh-cookie fallback below is the named divergence
    // that keeps an expired-token client able to sign out (6A).
    security: [{ [BEARER_AUTH]: [] }],
    middleware: [originGuard, optionalAuth] as const,
    responses: {
      200: jsonOk("Signed out", authBooleanResponseSchema),
      401: jsonError("Authentication required", [AuthErrorCode.UNAUTHENTICATED]),
      // Plan 4.6: sign-out deletes the auth cookie, so an Origin outside
      // the allowlist is refused before the cookie is touched.
      403: jsonError("Origin not allowed", [AuthErrorCode.INVALID_CREDENTIALS]),
      ...globalErrorResponses,
    },
  });

  app.openapi(route, async (c) => {
    // optionalAuth publishes the identity only when the bearer proved it;
    // widening the type here is what makes the fallback branch honest.
    const user: AuthenticatedUser | undefined = c.get("user");
    const requestId = getRequestId(c);
    // 6A: an access token expires in 15 minutes, and a client that can no
    // longer sign out keeps a live session and a live refresh token while
    // its cookie is deleted. The refresh cookie is the credential of last
    // resort: it identifies the same session, it is the thing the browser
    // still holds, and the Origin check above already ran. No credential
    // at all is still a 401.
    const cookieToken = getCookie(c, REFRESH_COOKIE);
    if (!user && !cookieToken) {
      return c.json(
        errorBody(
          AuthErrorCode.UNAUTHENTICATED,
          c.req.header("accept-language") ?? null,
        ),
        401,
      );
    }
    if (user) {
      const result = await service.signOut({
        sessionId: user.sessionId,
        ip: clientIp(c),
        userAgent: c.req.header("user-agent") ?? null,
        requestId,
      });
      deleteRefreshTokenCookie(c, options);
      if (!result.ok) return respondError(c, result);
      return c.json(true, 200);
    }
    const byCookie = await service.signOutWithRefreshToken({
      refreshToken: cookieToken as string,
      ip: clientIp(c),
      userAgent: c.req.header("user-agent") ?? null,
      requestId,
    });
    deleteRefreshTokenCookie(c, options);
    if (!byCookie.ok) return respondError(c, byCookie);
    return c.json(true, 200);
  });
}
