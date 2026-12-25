import type { Context } from "hono";
import { deleteCookie, setCookie } from "hono/cookie";
import { authPolicy } from "./rules.js";

// Refresh-token cookie discipline (plan 4.6), one home. Sign-in,
// refresh, sign-out and sign-up all use these, because a host that
// re-implements the cookie is a host that will set it wrong once.
export const REFRESH_COOKIE = "refresh_token";
export const REFRESH_COOKIE_PATH = "/auth";

export interface RefreshCookieOptions {
  /**
   * Books config.NODE_ENV. The cookie is Secure unless this is explicitly
   * "development" or "test": a deployment that forgets to set NODE_ENV, or
   * sets "staging", was previously served a non-Secure auth cookie over
   * HTTPS. SameSite=None forces Secure as well, as it must.
   */
  nodeEnv?: string;
  /** Books config.COOKIE_SAMESITE / COOKIE_DOMAIN. */
  cookieSameSite?: "lax" | "strict" | "none";
  cookieDomain?: string;
  /**
   * Plan 4.6: a write that sets or deletes an auth cookie checks its
   * Origin. Closed by default - see originRefused.
   */
  allowedOrigins?: string[];
  /**
   * The explicit way to turn the Origin check off: for local development
   * and for tests that are not exercising it. There is no other way to
   * make an unset allowlist mean "any origin", because that is the shape
   * of the mistake this guards against.
   */
  allowAnyOrigin?: boolean;
}

/**
 * Books setRefreshTokenCookie: HttpOnly, and Secure unless this is
 * explicitly a development or test environment (or SameSite=None, which
 * requires it). The default is the safe one: an unset NODE_ENV is not a
 * licence to send the cookie without Secure.
 */
export function isSecureCookieEnvironment(options: RefreshCookieOptions = {}): boolean {
  const env = options.nodeEnv;
  return env !== "development" && env !== "test";
}

export function setRefreshTokenCookie(
  c: Context,
  refreshToken: string,
  options: RefreshCookieOptions = {},
) {
  const sameSite = options.cookieSameSite ?? "lax";
  setCookie(c, REFRESH_COOKIE, refreshToken, {
    path: REFRESH_COOKIE_PATH,
    httpOnly: true,
    secure: isSecureCookieEnvironment(options) || sameSite === "none",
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
  const sameSite = options.cookieSameSite ?? "lax";
  // The same attributes the setter uses. A deletion cookie is matched by
  // name, path and domain, so this is not what makes deletion work - but
  // a browser that compares the rest of the attribute set (and a reader
  // of the response headers) should not see two shapes for one cookie.
  deleteCookie(c, REFRESH_COOKIE, {
    path: REFRESH_COOKIE_PATH,
    domain: options.cookieDomain || undefined,
    httpOnly: true,
    secure: isSecureCookieEnvironment(options) || sameSite === "none",
    sameSite:
      sameSite === "none" ? "None" : sameSite === "strict" ? "Strict" : "Lax",
  });
}

/**
 * True when the request must be refused because of its Origin.
 *
 * Fail-closed: an Origin-bearing request with no allowlist configured is
 * refused, because "nobody configured the list" is how a production
 * deployment ends up accepting every origin. A request with no Origin
 * header at all is not a browser request and is not refused here.
 * `allowAnyOrigin` is the explicit opt-out for development and tests.
 */
export function originRefused(
  c: Context,
  options: RefreshCookieOptions = {},
): boolean {
  const origin = c.req.header("origin");
  if (!origin) return false;
  const allowed = options.allowedOrigins ?? [];
  if (allowed.length === 0) return options.allowAnyOrigin !== true;
  return !allowed.includes(origin);
}
