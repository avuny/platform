import { Hono, type Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { refreshRequestSchema, signInRequestSchema } from "./contracts.js";
import {
  AuthErrorCode,
  authErrorHttpStatus,
  authErrorMessageKey,
  type AuthResult,
} from "./errors.js";
import { authPolicy } from "./rules.js";
import type { AuthService, SessionTokens } from "./service.js";
import type { SessionPlatform } from "./types.js";

// Standalone auth routes (plan 5.1). Cookie in, cookie out: a refresh
// token that arrived as a cookie leaves only as a cookie (4.6).
// Client IP/platform/cookie handling ported from books
// auth/shell/cookie.helper.ts (D-0005).
const REFRESH_COOKIE = "refresh_token";
const REFRESH_COOKIE_PATH = "/auth";

// Translations are injected by the product api intl layer (books
// pattern); auth owns codes + stable message keys only. Without a
// translator, msg falls back to the message key itself.
export interface AuthRoutesOptions {
  translateError?: (
    error: AuthErrorCode,
    acceptLanguage: string | null,
  ) => string;
  /** Books config.NODE_ENV: forwarded IP is read only outside production. */
  nodeEnv?: string;
  /** Books config.COOKIE_SAMESITE / COOKIE_DOMAIN. */
  cookieSameSite?: "lax" | "strict" | "none";
  cookieDomain?: string;
}

// The bucket a deployed request falls into when the platform address
// is missing (books #1685): a real, valid address on purpose, so the
// per-address limit keeps counting those requests together instead
// of switching itself off (fail-closed).
export const UNKNOWN_CLIENT_ADDRESS = "0.0.0.0";

/** A literal the database will accept as `inet` (books #1685). */
export function isIpLiteral(value: string): boolean {
  if (/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.test(value)) {
    return value.split(".").every((octet) => Number(octet) <= 255);
  }
  if (!value.includes(":") || !/^[0-9a-fA-F:]+$/.test(value)) return false;
  const compressions = value.match(/::/g)?.length ?? 0;
  if (compressions > 1 || value.includes(":::")) return false;
  const groups = value.split(":").filter((group) => group.length > 0);
  if (groups.some((group) => group.length > 4)) return false;
  return compressions === 1 ? groups.length <= 7 : groups.length === 8;
}

/**
 * The address the sign-in throttle counts (books #1685).
 * `cf-connecting-ip` is set by the platform and cannot be forged;
 * `x-forwarded-for`'s first entry is client-written, so it is only
 * read outside production. A deployed request without the trusted
 * header (or with a non-literal value) gets UNKNOWN_CLIENT_ADDRESS.
 */
export function getClientIp(
  header: (name: string) => string | undefined,
  nodeEnv: string | undefined,
): string | undefined {
  const platform = header("cf-connecting-ip")?.trim();
  if (platform && isIpLiteral(platform)) return platform;
  if (nodeEnv !== "production") {
    const forwarded = header("x-forwarded-for")?.split(",")[0]?.trim();
    return forwarded && isIpLiteral(forwarded) ? forwarded : undefined;
  }
  return UNKNOWN_CLIENT_ADDRESS;
}

/** Books getClientPlatform: header, never the request body. */
export function getClientPlatform(
  header: (name: string) => string | undefined,
): SessionPlatform {
  return header("x-client-platform")?.toLowerCase() === "mobile"
    ? "mobile"
    : "web";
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
  function respond<T>(c: Context, result: AuthResult<T>) {
    if (result.ok) return c.json(result.data as Record<string, unknown>);
    return c.json(
      errorBody(result.error, c.req.header("accept-language") ?? null),
      authErrorHttpStatus[result.error] as 401,
    );
  }
  // Books setRefreshTokenCookie: HttpOnly, Secure in production or
  // SameSite=None, config SameSite/domain, maxAge = refresh TTL.
  const setRefreshCookie = (c: Context, refreshToken: string) => {
    const sameSite = options.cookieSameSite ?? "lax";
    setCookie(c, REFRESH_COOKIE, refreshToken, {
      path: REFRESH_COOKIE_PATH,
      httpOnly: true,
      secure: options.nodeEnv === "production" || sameSite === "none",
      sameSite:
        sameSite === "none" ? "None" : sameSite === "strict" ? "Strict" : "Lax",
      domain: options.cookieDomain || undefined,
      maxAge: authPolicy.sessionIdleTtlSeconds,
    });
  };
  const clientIp = (c: Context) =>
    getClientIp((n) => c.req.header(n), options.nodeEnv) ?? null;
  const app = new Hono();

  app.post("/auth/sign-in", async (c) => {
    const parsed = signInRequestSchema.safeParse(
      await c.req.json().catch(() => null),
    );
    if (!parsed.success) {
      return c.json(
        errorBody(
          AuthErrorCode.VALIDATION_ERROR,
          c.req.header("accept-language") ?? null,
        ),
        422,
      );
    }
    const platform = getClientPlatform((n) => c.req.header(n));
    const result = await service.signIn({
      ...parsed.data,
      platform,
      ip: clientIp(c),
      userAgent: c.req.header("user-agent") ?? null,
      requestId: c.req.header("x-request-id") ?? null,
    });
    if (result.ok && platform === "web") {
      setRefreshCookie(c, result.data.refreshToken);
      const body: Record<string, unknown> = { ...result.data };
      delete body.refreshToken;
      return c.json(body);
    }
    if (result.ok) return c.json({ ...result.data });
    return respond(c, result);
  });

  app.post("/auth/refresh", async (c) => {
    const platform = getClientPlatform((n) => c.req.header(n));
    // Books D5: web cookie refresh requires the X-Requested-With
    // header (CSRF defence for the cookie path).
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
    const parsed = refreshRequestSchema.safeParse(
      await c.req.json().catch(() => ({})),
    );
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
    if (result.ok && cookieToken) {
      setRefreshCookie(c, result.data.refreshToken);
      const body: Record<string, unknown> = { ...result.data };
      delete body.refreshToken;
      return c.json(body);
    }
    if (result.ok) return c.json({ ...result.data });
    return respond(c, result);
  });

  app.post("/auth/sign-out", async (c) => {
    const auth = await requireAuthFromHeader(
      service,
      c.req.header("authorization"),
    );
    if (!auth.ok) return respond(c, auth);
    const result = await service.signOut({
      sessionId: auth.data.sessionId,
      ip: clientIp(c),
      userAgent: c.req.header("user-agent") ?? null,
      requestId: c.req.header("x-request-id") ?? null,
    });
    deleteCookie(c, REFRESH_COOKIE, {
      path: REFRESH_COOKIE_PATH,
      domain: options.cookieDomain || undefined,
    });
    return respond(c, result);
  });

  return app;
}

export async function requireAuthFromHeader(
  service: AuthService,
  authorization: string | undefined,
) {
  const token = authorization?.startsWith("Bearer ")
    ? authorization.slice(7).trim()
    : "";
  return service.requireAuth(token);
}

export type { SessionTokens };
