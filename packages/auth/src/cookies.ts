import type { Context } from "hono";
import { deleteCookie, setCookie } from "hono/cookie";
import { authPolicy } from "./rules.js";

// Refresh-token cookie discipline (plan 4.6), one home. Sign-in,
// refresh, sign-out and sign-up all use these, because a host that
// re-implements the cookie is a host that will set it wrong once.
export const REFRESH_COOKIE = "refresh_token";
export const REFRESH_COOKIE_PATH = "/auth";

export interface RefreshCookieOptions {
  /** Books config.NODE_ENV: Secure is set in production or under SameSite=None. */
  nodeEnv?: string;
  /** Books config.COOKIE_SAMESITE / COOKIE_DOMAIN. */
  cookieSameSite?: "lax" | "strict" | "none";
  cookieDomain?: string;
  /**
   * Plan 4.6: a write that sets or deletes an auth cookie checks its
   * Origin. An unset list means no check, which a production deployment
   * must not leave unset.
   */
  allowedOrigins?: string[];
}

/** Books setRefreshTokenCookie: HttpOnly, Secure in production or under SameSite=None. */
export function setRefreshTokenCookie(
  c: Context,
  refreshToken: string,
  options: RefreshCookieOptions = {},
) {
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
}

export function deleteRefreshTokenCookie(
  c: Context,
  options: RefreshCookieOptions = {},
) {
  deleteCookie(c, REFRESH_COOKIE, {
    path: REFRESH_COOKIE_PATH,
    domain: options.cookieDomain || undefined,
  });
}

/** True when the request carries an Origin outside the allowlist. */
export function originRefused(c: Context, allowedOrigins?: string[]): boolean {
  const origin = c.req.header("origin");
  return Boolean(allowedOrigins?.length) && Boolean(origin) && !allowedOrigins!.includes(origin!);
}
