import { Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { refreshRequestSchema, signInRequestSchema } from "./contracts.js";
import {
  AuthErrorCode,
  authErrorHttpStatus,
  authErrorMessageKey,
  type AuthResult,
} from "./errors.js";
import type { AuthService, SessionTokens } from "./service.js";

// Standalone auth routes (plan 5.1). Cookie in, cookie out: a refresh
// token that arrived as a cookie leaves only as a cookie (4.6).
const REFRESH_COOKIE = "refresh_token";

// Translations are injected by the product api intl layer (books
// pattern); auth owns codes + stable message keys only. Without a
// translator, msg falls back to the message key itself.
export interface AuthRoutesOptions {
  translateError?: (
    error: AuthErrorCode,
    acceptLanguage: string | null,
  ) => string;
}

export function createAuthRoutes(
  service: AuthService,
  options: AuthRoutesOptions = {},
) {
  const errorBody = (
    error: AuthErrorCode,
    acceptLanguage: string | null,
  ) => ({
    error,
    messageKey: authErrorMessageKey[error],
    msg:
      options.translateError?.(error, acceptLanguage) ??
      authErrorMessageKey[error],
  });
  function respond<T>(
    c: {
      json: (body: unknown, status?: number) => Response;
      req: { header: (name: string) => string | undefined };
    },
    result: AuthResult<T>,
  ) {
    if (result.ok) return c.json(result.data as Record<string, unknown>);
    return c.json(
      errorBody(result.error, c.req.header("accept-language") ?? null),
      authErrorHttpStatus[result.error],
    );
  }
  const app = new Hono();

  app.post("/auth/sign-in", async (c) => {
    const parsed = signInRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json(
        errorBody(AuthErrorCode.VALIDATION_ERROR, c.req.header("accept-language") ?? null),
        422,
      );
    }
    const result = await service.signIn({
      ...parsed.data,
      ip: c.req.header("cf-connecting-ip") ?? null,
      userAgent: c.req.header("user-agent") ?? null,
      requestId: c.req.header("x-request-id") ?? null,
    });
    if (result.ok && parsed.data.platform === "web") {
      setCookie(c, REFRESH_COOKIE, result.data.refreshToken, {
        httpOnly: true, secure: true, sameSite: "Lax", path: "/auth",
      });
      const body: Record<string, unknown> = { ...result.data };
      delete body.refreshToken;
      return c.json({ ...body, accessTokenExpiresAt: result.data.accessTokenExpiresAt.toISOString() });
    }
    if (result.ok) {
      return c.json({
        ...result.data,
        accessTokenExpiresAt: result.data.accessTokenExpiresAt.toISOString(),
      });
    }
    return respond(c, result);
  });

  app.post("/auth/refresh", async (c) => {
    const cookieToken = getCookie(c, REFRESH_COOKIE);
    const parsed = refreshRequestSchema.safeParse(await c.req.json().catch(() => ({})));
    const token = cookieToken ?? (parsed.success ? parsed.data.refreshToken : undefined);
    if (!token) {
      return c.json(
        errorBody(AuthErrorCode.SESSION_NOT_FOUND, c.req.header("accept-language") ?? null),
        401,
      );
    }
    const result = await service.refresh({
      refreshToken: token,
      ip: c.req.header("cf-connecting-ip") ?? null,
      userAgent: c.req.header("user-agent") ?? null,
      requestId: c.req.header("x-request-id") ?? null,
    });
    if (result.ok && cookieToken) {
      setCookie(c, REFRESH_COOKIE, result.data.refreshToken, {
        httpOnly: true, secure: true, sameSite: "Lax", path: "/auth",
      });
      const body: Record<string, unknown> = { ...result.data };
      delete body.refreshToken;
      return c.json({ ...body, accessTokenExpiresAt: result.data.accessTokenExpiresAt.toISOString() });
    }
    if (result.ok) {
      return c.json({
        ...result.data,
        accessTokenExpiresAt: result.data.accessTokenExpiresAt.toISOString(),
      });
    }
    return respond(c, result);
  });

  app.post("/auth/sign-out", async (c) => {
    const auth = await requireAuthFromHeader(service, c.req.header("authorization"));
    if (!auth.ok) return respond(c, auth);
    const result = await service.signOut({
      sessionId: auth.data.sessionId,
      ip: c.req.header("cf-connecting-ip") ?? null,
      userAgent: c.req.header("user-agent") ?? null,
      requestId: c.req.header("x-request-id") ?? null,
    });
    deleteCookie(c, REFRESH_COOKIE, { path: "/auth" });
    return respond(c, result);
  });

  return app;
}

export async function requireAuthFromHeader(
  service: AuthService,
  authorization: string | undefined,
) {
  const token = authorization?.startsWith("Bearer ") ? authorization.slice(7) : "";
  return service.requireAuth(token);
}

export type { SessionTokens };
