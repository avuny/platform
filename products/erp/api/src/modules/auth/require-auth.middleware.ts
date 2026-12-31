import { authErrorMessageKey } from "@avuny/auth/contracts";
import { requireAuthFromHeader } from "@avuny/auth/hono";
import { createMiddleware } from "hono/factory";
import type { AuthModuleDeps } from "./deps.js";
import { translateAuthError } from "../../intl/auth-messages.js";

/** Identity proven by requireAuth, carried on the request context. */
export interface AuthenticatedUser {
  identityId: string;
  sessionId: string;
}

export interface AuthContextEnv {
  Variables: {
    user: AuthenticatedUser;
  };
}

/**
 * requireAuth middleware factory (issue #174; books
 * modules/auth/shell/require-auth.middleware.ts cleaned): verifies
 * the Bearer access token and active session exactly once, in route
 * middleware — handlers read the typed context user and never
 * re-check auth (no double requireAuth). Cleaned vs books: the auth
 * service is injected by the composition root (no singleton db, no
 * direct token/session queries here — `@avuny/auth` owns that), and
 * the 401 body keeps this api's existing auth error envelope
 * (code + messageKey + intl msg), unchanged for /auth/me.
 * requirePermission is deliberately absent: no permission model
 * exists in erp/api yet, and inventing one is not this lane
 * (proposed default on the board, 8116407805).
 */
export function createRequireAuth(deps: Pick<AuthModuleDeps, "auth">) {
  return createMiddleware<AuthContextEnv>(async (c, next) => {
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
    // The context carries identity and session only: requireAuth also returns
    // the security version it authorised against, which is for the service that
    // needs it, not for a response body. /auth/me and its tests see the shape
    // they always saw.
    c.set("user", {
      identityId: result.data.identityId,
      sessionId: result.data.sessionId,
    });
    await next();
  });
}
