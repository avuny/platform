import { createRoute, OpenAPIHono, type Hook } from "@hono/zod-openapi";
import type { Context } from "hono";
import { z } from "@avuny/zod";
import { getCookie } from "hono/cookie";
import { bodyLimit } from "hono/body-limit";
import {
  apiValidationErrorSchema,
  authErrorSchema,
  refreshRequestSchema,
  sessionTokensSchema,
  signInRequestSchema,
} from "./contracts.js";
import {
  AuthErrorCode,
  authErrorHttpStatus,
  authErrorMessageKey,
  type AuthResult,
} from "./errors.js";
import {
  deleteRefreshTokenCookie,
  originRefused as requestOriginRefused,
  REFRESH_COOKIE,
  setRefreshTokenCookie,
  type RefreshCookieOptions,
} from "./cookies.js";
import { authPolicy } from "./rules.js";
import type { AuthService, SessionTokens } from "./service.js";
import type { SessionPlatform } from "./types.js";

// Standalone auth routes (plan 5.1), Hono OpenAPI like books
// apps/server (Khaled 2026-12-22): createRoute definitions with
// operationId/tags/summary/request/responses on an OpenAPIHono
// router, never plain hono. Named dependency: when @avuny/hono
// migrates (issue #18), createOpenAPIRouter/handleResult replace
// the local router + validation hook below, and the product api
// adopts books' build-time generated OpenAPI document.
// Cookie in, cookie out (plan 4.6). Client IP/platform/cookie
// handling ported from books auth/shell/cookie.helper.ts (D-0005).

// Books @avuny/hono validationHook shape: 422 VALIDATION_ERROR with
// per-field issues. Local until @avuny/hono lands (issue #18).
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- books @avuny/hono Hook<any, any, any, any>
export const authValidationHook: Hook<any, any, any, any> = (result, c) => {
  if (result.success) return undefined;
  return c.json(
    {
      success: false,
      type: "validation",
      code: "VALIDATION_ERROR",
      message: "Invalid request data",
      errors: result.error.issues.map((issue) => ({
        path: issue.path.filter(
          (key): key is string | number => typeof key !== "symbol",
        ),
        code: issue.code,
        message: issue.message,
      })),
    },
    422,
  );
};

const errorResponse = (description: string) => ({
  description,
  content: { "application/json": { schema: authErrorSchema } },
});
const validationErrorResponse = {
  422: {
    description: "Validation error",
    content: { "application/json": { schema: apiValidationErrorSchema } },
  },
} as const;

const signInRoute = createRoute({
  method: "post",
  path: "/auth/sign-in",
  operationId: "signIn",
  tags: ["auth"],
  summary: "Sign in with any identifier and password",
  request: {
    body: { content: { "application/json": { schema: signInRequestSchema } } },
  },
  responses: {
    200: {
      description: "Sign-in successful",
      content: { "application/json": { schema: sessionTokensSchema } },
    },
    401: errorResponse("Invalid credentials"),
    403: errorResponse("Account suspended"),
    429: errorResponse("Too many attempts"),
    ...validationErrorResponse,
  },
});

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

// S3 account management. The session list is a display surface: it
// carries no refresh token and no hash, only what a client needs to
// recognise a device and decide to end it.
const sessionSummarySchema = z.object({
  id: z.string(),
  platform: z.string(),
  createdAt: z.string(),
  idleExpiresAt: z.string(),
  absoluteExpiresAt: z.string(),
  revokedAt: z.string().nullable(),
  current: z.boolean(),
});

// #230 review B4: a page, not "all of them". `truncated` is the signal
// that older rows exist, so a client can offer more instead of showing a
// silently short list.
const sessionListSchema = z.object({
  sessions: z.array(sessionSummarySchema),
  truncated: z.boolean(),
});

const listSessionsRoute = createRoute({
  method: "get",
  path: "/auth/sessions",
  operationId: "listSessions",
  tags: ["auth"],
  summary: "List the caller's sessions, live ones first",
  responses: {
    200: {
      description: "One page of the caller's sessions, the calling one included",
      content: { "application/json": { schema: sessionListSchema } },
    },
    401: errorResponse("Authentication required"),
  },
});

const revokeSessionRoute = createRoute({
  method: "delete",
  path: "/auth/sessions/{sessionId}",
  operationId: "revokeSession",
  tags: ["auth"],
  summary: "Revoke one of the caller's sessions",
  request: { params: z.object({ sessionId: z.string() }) },
  responses: {
    200: {
      description: "Revoked (or already revoked)",
      content: { "application/json": { schema: z.boolean() } },
    },
    401: errorResponse("Authentication required, or session not the caller's"),
    403: errorResponse("Origin not allowed"),
  },
});

const signOutAllRoute = createRoute({
  method: "post",
  path: "/auth/sessions/sign-out-all",
  operationId: "signOutAll",
  tags: ["auth"],
  summary: "Revoke every session of the caller, including this one",
  responses: {
    200: {
      description: "How many sessions were ended",
      content: {
        "application/json": { schema: z.object({ revoked: z.number().int() }) },
      },
    },
    401: errorResponse("Authentication required"),
    403: errorResponse("Origin not allowed"),
  },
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
  // Error responses only; success bodies are returned typed by each
  // route handler so OpenAPI response types stay exact.
  function respondError(
    c: Context,
    result: Extract<AuthResult<unknown>, { ok: false }>,
  ) {
    return c.json(
      errorBody(result.error, c.req.header("accept-language") ?? null),
      authErrorHttpStatus[result.error] as 401,
    );
  }
  // The cookie itself lives in ./cookies.ts so sign-up sets the same one.
  const setRefreshCookie = (c: Context, refreshToken: string) =>
    setRefreshTokenCookie(c, refreshToken, options);
  const clientIp = (c: Context) =>
    getClientIp((n) => c.req.header(n), options.nodeEnv) ?? null;
  const app = new OpenAPIHono({ defaultHook: authValidationHook });
  // Input limit (6B): an auth body is a few short fields, so anything
  // larger is refused before it is parsed. No new error code is invented
  // for this - the code set is books-verbatim - so the status carries the
  // meaning and the body keeps the shipped VALIDATION_ERROR code.
  app.use(
    bodyLimit({
      maxSize: authPolicy.requestBodyMaxBytes,
      onError: (c) =>
        c.json(
          errorBody(
            AuthErrorCode.VALIDATION_ERROR,
            c.req.header("accept-language") ?? null,
          ),
          413,
        ),
    }),
  );

  const originRefused = (c: Context) => requestOriginRefused(c, options);
  const platformFor = (c: Context) =>
    resolveClientPlatform({
      claimed: getClientPlatform((n) => c.req.header(n)),
      hasRefreshCookie: Boolean(getCookie(c, REFRESH_COOKIE)),
      origin: c.req.header("origin"),
    });

  app.openapi(signInRoute, async (c) => {
    const parsed = { success: true as const, data: c.req.valid("json") };
    // Plan 4.6: a write that sets an auth cookie checks its Origin.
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
    const result = await service.signIn({
      ...parsed.data,
      platform,
      ip: clientIp(c),
      userAgent: c.req.header("user-agent") ?? null,
      requestId: c.req.header("x-request-id") ?? null,
    });
    if (result.ok && platform === "web") {
      setRefreshCookie(c, result.data.refreshToken);
      const body = { ...result.data, refreshToken: undefined };
      return c.json(body, 200);
    }
    if (result.ok) return c.json(result.data, 200);
    return respondError(c, result);
  });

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

  app.openapi(listSessionsRoute, async (c) => {
    const bearer = (c.req.header("authorization") ?? "").replace(/^Bearer /, "").trim();
    const result = await service.listSessions(bearer);
    if (!result.ok) return respondError(c, result);
    return c.json({
      sessions: result.data.sessions.map((session) => ({
        id: session.id,
        platform: session.platform,
        createdAt: session.createdAt.toISOString(),
        idleExpiresAt: session.idleExpiresAt.toISOString(),
        absoluteExpiresAt: session.absoluteExpiresAt.toISOString(),
        revokedAt: session.revokedAt ? session.revokedAt.toISOString() : null,
        current: session.current,
      })),
      truncated: result.data.truncated,
    }, 200);
  });

  app.openapi(revokeSessionRoute, async (c) => {
    // A write that can end a session checks its Origin, like the writes
    // that set or delete the refresh cookie.
    if (originRefused(c)) {
      return c.json(
        errorBody(
          AuthErrorCode.INVALID_CREDENTIALS,
          c.req.header("accept-language") ?? null,
        ),
        403,
      );
    }
    const result = await service.revokeSession({
      accessToken: (c.req.header("authorization") ?? "").replace(/^Bearer /, "").trim(),
      sessionId: c.req.valid("param").sessionId,
      ip: clientIp(c),
      userAgent: c.req.header("user-agent") ?? null,
      requestId: c.req.header("x-request-id") ?? null,
    });
    if (!result.ok) return respondError(c, result);
    return c.json(true, 200);
  });

  app.openapi(signOutAllRoute, async (c) => {
    if (originRefused(c)) {
      return c.json(
        errorBody(
          AuthErrorCode.INVALID_CREDENTIALS,
          c.req.header("accept-language") ?? null,
        ),
        403,
      );
    }
    const result = await service.signOutAllSessions({
      accessToken: (c.req.header("authorization") ?? "").replace(/^Bearer /, "").trim(),
      ip: clientIp(c),
      userAgent: c.req.header("user-agent") ?? null,
      requestId: c.req.header("x-request-id") ?? null,
    });
    if (!result.ok) return respondError(c, result);
    deleteRefreshTokenCookie(c, options);
    return c.json(result.data, 200);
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
// OTP routes live in ./otp/routes.ts but reach clients through this
// entry, so a composition root importing @avuny/auth/hono gets both and
// the package root stays free of Hono (AGENTS.md, plan 5.1).
export { createOtpRoutes, type OtpRoutesOptions } from "./otp/routes.js";
export { createSignUpRoutes, type SignUpRoutesOptions } from "./signup/routes.js";
