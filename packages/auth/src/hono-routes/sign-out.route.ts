import { createRoute } from "@hono/zod-openapi";
import { getCookie } from "hono/cookie";
import { z } from "@avuny/zod";
import { deleteRefreshTokenCookie, REFRESH_COOKIE } from "../cookies.js";
import { AuthErrorCode } from "../errors.js";
import { errorResponse, type AuthRouteDeps, requireAuthFromHeader, type AuthRouter } from "./route-deps.js";

const signOutRoute = createRoute({
  method: "post",
  path: "/auth/sign-out",
  operationId: "signOut",
  tags: ["auth"],
  summary: "Sign out and revoke the current session",
  responses: {
    200: {
      description: "Signed out",
      content: { "application/json": { schema: z.boolean() } },
    },
    401: errorResponse("Authentication required"),
    // Plan 4.6: sign-out deletes the auth cookie, so an Origin outside
    // the allowlist is refused before the cookie is touched.
    403: errorResponse("Origin not allowed"),
  },
});

export function registerSignOutRoute(app: AuthRouter, deps: AuthRouteDeps) {
  const { service, options, errorBody, respondError, clientIp, originRefused } = deps;
  app.openapi(signOutRoute, async (c) => {
    // Plan 4.6: a write that deletes an auth cookie checks its Origin,
    // same as the writes that set one.
    if (originRefused(c)) {
      return c.json(
        errorBody(
          AuthErrorCode.INVALID_CREDENTIALS,
          c.req.header("accept-language") ?? null,
        ),
        403,
      );
    }
    const auth = await requireAuthFromHeader(
      service,
      c.req.header("authorization"),
    );
    // 6A: an access token expires in 15 minutes, and a client that can no
    // longer sign out keeps a live session and a live refresh token while
    // its cookie is deleted. The refresh cookie is the credential of last
    // resort: it identifies the same session, it is the thing the browser
    // still holds, and the Origin check above already ran. No credential
    // at all is still a 401.
    const cookieToken = getCookie(c, REFRESH_COOKIE);
    if (!auth.ok && !cookieToken) return respondError(c, auth);
    if (auth.ok) {
      const result = await service.signOut({
        sessionId: auth.data.sessionId,
        ip: clientIp(c),
        userAgent: c.req.header("user-agent") ?? null,
        requestId: c.req.header("x-request-id") ?? null,
      });
      deleteRefreshTokenCookie(c, options);
      if (!result.ok) return respondError(c, result);
      return c.json(true, 200);
    }
    const byCookie = await service.signOutWithRefreshToken({
      refreshToken: cookieToken as string,
      ip: clientIp(c),
      userAgent: c.req.header("user-agent") ?? null,
      requestId: c.req.header("x-request-id") ?? null,
    });
    deleteRefreshTokenCookie(c, options);
    if (!byCookie.ok) return respondError(c, byCookie);
    return c.json(true, 200);
  });
}
