import { createMiddleware } from "hono/factory";
import { AuthErrorCode } from "../errors.js";
import type { AuthenticatedCaller, AuthService } from "../service.js";
import type { AuthRoutePlumbing } from "./route-deps.js";

// Route middleware for the protected auth routes (#424, route skill
// MIDDLEWARE section): a protected route declares
// `middleware: [originGuard, requireAuth] as const` and its handler reads
// the proven identity from `c.get("user")`, never from the Authorization
// header. The instances are built in the route deps factories; a route
// file never constructs one.

/**
 * The identity requireAuth proved, carried on the request context. `id`
 * is the identity id under the name `@avuny/hono`'s ContextVariableMap
 * already declares for `user`, so the two typings agree instead of
 * intersecting into a shape neither side wrote.
 */
export interface AuthenticatedUser extends AuthenticatedCaller {
  id: string;
}

export interface AuthContextEnv {
  Variables: {
    user: AuthenticatedUser;
  };
}

/**
 * The bearer token a request presents, or "" when it presents none. One
 * parser for every authenticated route: removal and re-auth read this
 * header differently, and the looser copy accepted any seven characters
 * in front of a token (dual 6559745801, non-blocking).
 */
export function bearerToken(header: string | undefined): string {
  if (!header) return "";
  const match = /^Bearer\s+(\S.*)$/i.exec(header.trim());
  return match?.[1]?.trim() ?? "";
}

const toUser = (caller: AuthenticatedCaller): AuthenticatedUser => ({
  ...caller,
  id: caller.identityId,
});

/**
 * Origin refusal as middleware, declared first in the pair per #424's
 * acceptance. No 403/401 precedence approval is claimed for that order
 * (khni #420 8309182237); D-AUTH-13 returns as its own decision with examples.
 */
export function createOriginGuard(plumbing: AuthRoutePlumbing) {
  return createMiddleware<AuthContextEnv>(async (c, next) => {
    if (plumbing.originRefused(c)) {
      return c.json(
        plumbing.errorBody(
          AuthErrorCode.INVALID_CREDENTIALS,
          c.req.header("accept-language") ?? null,
        ),
        403,
      );
    }
    await next();
  });
}

/**
 * Bearer verification as middleware: the one place a protected route's
 * token is checked. Every failure is the same UNAUTHENTICATED 401 the
 * services answered with when they verified the token themselves.
 */
export function createRequireAuth(
  service: AuthService,
  plumbing: AuthRoutePlumbing,
) {
  return createMiddleware<AuthContextEnv>(async (c, next) => {
    const result = await service.requireAuth(
      bearerToken(c.req.header("authorization")),
    );
    if (!result.ok) {
      return c.json(
        plumbing.errorBody(
          result.error,
          c.req.header("accept-language") ?? null,
        ),
        401,
      );
    }
    c.set("user", toUser(result.data));
    await next();
  });
}

/**
 * Sign-out's form of requireAuth, and the one named divergence from the
 * pair: an expired access token must not stop a client signing out,
 * because the refresh cookie still identifies the session (6A in
 * sign-out.route.ts). So this proves the caller when it can, publishes
 * the identity in the context exactly as requireAuth does, and never
 * refuses: the handler decides between the proven session, the cookie
 * fallback, and the 401 when neither credential exists.
 */
export function createOptionalAuth(service: AuthService) {
  return createMiddleware<AuthContextEnv>(async (c, next) => {
    const result = await service.requireAuth(
      bearerToken(c.req.header("authorization")),
    );
    if (result.ok) c.set("user", toUser(result.data));
    await next();
  });
}
