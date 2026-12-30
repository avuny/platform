import type { createOpenAPIRouter } from "@avuny/hono";
import type { Context } from "hono";
import { getCookie } from "hono/cookie";
import { jsonError } from "@avuny/hono";
import { z } from "@avuny/zod";
import { apiValidationErrorSchema, authErrorSchema } from "../contracts.js";
import {
  authErrorHttpStatus,
  authErrorMessageKey,
  type AuthErrorCode,
  type AuthResult,
} from "../errors.js";
import {
  originRefused as requestOriginRefused,
  REFRESH_COOKIE,
  setRefreshTokenCookie,
  type RefreshCookieOptions,
} from "../cookies.js";
import type { IdentifierService } from "../identifiers/service.js";
import type { IssuanceService } from "../issuance/service.js";
import type { ResetService } from "../reset/service.js";
import type { AuthService } from "../service.js";
import type { SessionPlatform } from "../types.js";

// Shared deps for the auth hono-routes (issue #174, books
// module/hono-routes shape cleaned): types + factory wiring only,
// no singletons. Each *.route.ts holds one createRoute + handler
// and registers on the router the factory in ./index.ts builds.
export type AuthRouter = ReturnType<typeof createOpenAPIRouter>;

/**
 * A 422 that can answer two different bodies: the domain error the route
 * declares, and the validation envelope the router's hook returns before a
 * handler ever runs. Declaring only the domain shape was a contract that lied
 * about half its own status - a request that fails schema validation gets
 * `{success,type,code,message,errors}`, not `{error,messageKey,msg}` (dual
 * 6560393933 and 6560415054, blocking 3). Both shapes are the truth, so both
 * are declared.
 */
export function jsonErrorWithValidation(
  description: string,
  codes: readonly [string, ...string[]],
): {
  description: string;
  content: { "application/json": { schema: z.ZodType } };
} {
  const domain = jsonError(description, codes as [string, ...string[]]);
  return {
    description,
    content: {
      "application/json": {
        schema: z.union([
          domain.content["application/json"].schema,
          apiValidationErrorSchema,
        ]),
      },
    },
  };
}

export const errorResponse = (
  description: string,
): {
  description: string;
  content: { "application/json": { schema: typeof authErrorSchema } };
} => ({
  description,
  content: { "application/json": { schema: authErrorSchema } },
});

// Translations are injected by the product api intl layer (books
// pattern); auth owns codes + stable message keys only. Without a
// translator, msg falls back to the message key itself.
export interface AuthRoutesOptions extends RefreshCookieOptions {
  translateError?: (
    error: AuthErrorCode,
    acceptLanguage: string | null,
  ) => string;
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

/**
 * Plan 4.6: a refresh token that arrived as a cookie leaves only as a
 * cookie, whatever the client says it is. So the shape of the response
 * is decided by the request, not by the client's claim: a refresh
 * cookie or an Origin header means a browser, and a browser never gets
 * a refresh token in a body. Only a request with neither can present as
 * mobile. The remaining divergence is named in the PR: a server-side
 * client that sends no Origin can still claim mobile, which is the
 * books-ported part and cannot be told apart from a native app.
 */
export function resolveClientPlatform(input: {
  claimed: SessionPlatform;
  hasRefreshCookie: boolean;
  origin: string | undefined;
}): SessionPlatform {
  if (input.hasRefreshCookie) return "web";
  if (input.origin) return "web";
  return input.claimed;
}

export interface AuthRouteDeps {
  service: AuthService;
  options: AuthRoutesOptions;
  errorBody: (error: AuthErrorCode, acceptLanguage: string | null) => {
    error: AuthErrorCode;
    messageKey: string;
    msg: string;
  };
  // Generic so each handler keeps its exact OpenAPI typed-response
  // union; the body/status pair is built once in createAuthRouteDeps.
  respondError: <T>(
    c: Context,
    result: Extract<AuthResult<unknown>, { ok: false }>,
  ) => T;
  setRefreshCookie: (c: Context, refreshToken: string) => void;
  clientIp: (c: Context) => string | null;
  originRefused: (c: Context) => boolean;
  platformFor: (c: Context) => SessionPlatform;
}

/** The parts of the deps that depend only on the route options. */
export interface AuthRoutePlumbing {
  errorBody: AuthRouteDeps["errorBody"];
  respondError: AuthRouteDeps["respondError"];
  clientIp: AuthRouteDeps["clientIp"];
  originRefused: AuthRouteDeps["originRefused"];
}

/**
 * The error plumbing every auth route family shares: one error body builder,
 * one status mapping, one client address, one Origin check. Extracted so the
 * S3 account routes answer a refusal in exactly the shape the rest of the auth
 * surface does - a second copy of this would drift the moment one of them
 * changed.
 */
export function createRoutePlumbing(
  options: AuthRoutesOptions,
): AuthRoutePlumbing {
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
  // Error responses only; success bodies are returned typed by each
  // route handler so OpenAPI response types stay exact.
  function respondError(
    c: Context,
    result: Extract<AuthResult<unknown>, { ok: false }>,
  ) {
    return c.json(
      errorBody(result.error, c.req.header("accept-language") ?? null),
      authErrorHttpStatus[result.error] as 401,
    ) as never;
  }
  const clientIp = (c: Context) =>
    getClientIp((n) => c.req.header(n), options.nodeEnv) ?? null;
  const originRefused = (c: Context) => requestOriginRefused(c, options);
  return { errorBody, respondError, clientIp, originRefused };
}

export function createAuthRouteDeps(
  service: AuthService,
  options: AuthRoutesOptions,
): AuthRouteDeps {
  const plumbing = createRoutePlumbing(options);
  // The cookie itself lives in ../cookies.ts so sign-up sets the same one.
  const setRefreshCookie = (c: Context, refreshToken: string) =>
    setRefreshTokenCookie(c, refreshToken, options);
  const platformFor = (c: Context) =>
    resolveClientPlatform({
      claimed: getClientPlatform((n) => c.req.header(n)),
      hasRefreshCookie: Boolean(getCookie(c, REFRESH_COOKIE)),
      origin: c.req.header("origin"),
    });
  return {
    service,
    options,
    ...plumbing,
    setRefreshCookie,
    platformFor,
  };
}

/**
 * Deps for the S3 account routes. They answer the same refusals as the rest of
 * the auth surface, so they take the same plumbing, and they need no
 * AuthService of their own: the identifier service holds the one it was built
 * with, which is what makes a proof bound to a session checkable at all.
 */
export interface AccountRouteDeps extends AuthRoutePlumbing {
  reset: ResetService;
  identifiers: IdentifierService;
  /** #383: proof issuance, so the account endpoints are reachable at all. */
  issuance: IssuanceService;
  options: AuthRoutesOptions;
}

// `auth` used to sit here and nothing read it: the identifier service holds the
// AuthService it was built with, and re-auth issuance proves the caller inside
// the issuance service. Dead wiring is a lie about the dependencies, so it is
// gone rather than kept for symmetry (dual 6559745801).
export function createAccountRouteDeps(
  reset: ResetService,
  identifiers: IdentifierService,
  issuance: IssuanceService,
  options: AuthRoutesOptions,
): AccountRouteDeps {
  return {
    reset,
    identifiers,
    issuance,
    options,
    ...createRoutePlumbing(options),
  };
}

/**
 * The bearer token a request presents, or "" when it presents none. One parser
 * for every authenticated route: removal and re-auth read this header
 * differently, and the looser copy accepted any seven characters in front of a
 * token (dual 6559745801, non-blocking).
 */
export function bearerToken(header: string | undefined): string {
  if (!header) return "";
  const match = /^Bearer\s+(\S.*)$/i.exec(header.trim());
  return match?.[1]?.trim() ?? "";
}

/**
 * How a route pushes work that must outlive the response. A Worker exposes
 * `c.executionCtx.waitUntil`; a Node host or a test does not, and reading that
 * getter throws. So the request context is preferred when it exists and the
 * caller's default is used when it does not - the failure this replaces was a
 * fixed detached `void task()`, which a Worker isolate can kill after the
 * response has already been sent (gate 8219804926, finding 1).
 */
export function executionContextScheduler(
  c: Context,
): ((task: () => Promise<void>) => void) | undefined {
  let ctx: { waitUntil(promise: Promise<unknown>): void } | undefined;
  try {
    ctx = c.executionCtx;
  } catch {
    ctx = undefined;
  }
  if (!ctx) return undefined;
  const bound = ctx;
  return (task) => {
    bound.waitUntil(task());
  };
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
