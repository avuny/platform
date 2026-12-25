import { createRoute, OpenAPIHono } from "@hono/zod-openapi";
import type { Context } from "hono";
import { getCookie } from "hono/cookie";
import { bodyLimit } from "hono/body-limit";
import { z } from "@avuny/zod";
import {
  apiValidationErrorSchema,
  authErrorSchema,
  sessionTokensSchema,
  signUpRequestSchema,
} from "../contracts.js";
import {
  originRefused,
  REFRESH_COOKIE,
  setRefreshTokenCookie,
  type RefreshCookieOptions,
} from "../cookies.js";
import {
  AuthErrorCode,
  authErrorMessageKey,
  authErrorHttpStatus,
  type AuthResult,
} from "../errors.js";
import { authValidationHook, getClientIp, getClientPlatform, resolveClientPlatform } from "../hono.js";
import { authPolicy } from "../rules.js";
import type { SignUpService } from "./service.js";

// Sign-up route (plan 4.4, books apps/server auth/hono-routes/sign-up).
// 201 with the session tokens, and the refresh token leaves by exactly
// the same rule as sign-in: a web request gets it as an HttpOnly cookie
// and never in the body, a mobile request gets it in the body. Auth owns
// that rule (./cookies.ts); a host mounts this and never forks it.
// The 422 slot carries two different bodies and both are real: the
// validation hook answers with `apiValidationErrorSchema`, and a weak
// password answers with `authErrorSchema`. Declaring only the first
// would publish a schema the weak-password body does not match, and the
// generated client would be wrong the day 032 mounts this.
const signUp422Schema = z.union([apiValidationErrorSchema, authErrorSchema]);

const signUpRoute = createRoute({
  method: "post",
  path: "/auth/sign-up",
  operationId: "signUp",
  tags: ["auth"],
  summary: "Create an account from a verified proof",
  request: {
    body: { content: { "application/json": { schema: signUpRequestSchema } } },
  },
  responses: {
    201: {
      description: "Account created and session issued",
      content: { "application/json": { schema: sessionTokensSchema } },
    },
    400: {
      description: "Invalid, expired or mismatched verification proof",
      content: { "application/json": { schema: authErrorSchema } },
    },
    401: {
      description: "Identifier already registered",
      content: { "application/json": { schema: authErrorSchema } },
    },
    403: {
      description: "Origin not allowed",
      content: { "application/json": { schema: authErrorSchema } },
    },
    422: {
      description: "Weak password or validation failure",
      content: { "application/json": { schema: signUp422Schema } },
    },
  },
});

export interface SignUpRoutesOptions extends RefreshCookieOptions {
  translateError?: (error: AuthErrorCode, acceptLanguage: string | null) => string;
}

export function createSignUpRoutes(
  service: SignUpService,
  options: SignUpRoutesOptions = {},
) {
  const errorBody = (error: AuthErrorCode, acceptLanguage: string | null) => ({
    error,
    messageKey: authErrorMessageKey[error],
    msg: options.translateError?.(error, acceptLanguage) ?? authErrorMessageKey[error],
  });
  const respondError = (c: Context, result: AuthResult<unknown>) => {
    if (result.ok) throw new Error("respondError on a success");
    return c.json(
      errorBody(result.error, c.req.header("accept-language") ?? null),
      authErrorHttpStatus[result.error] as never,
    );
  };
  const clientIp = (c: Context) =>
    getClientIp((n) => c.req.header(n), options.nodeEnv) ?? null;
  // Same resolution as sign-in: a cookie or an Origin means a browser,
  // and a browser never receives a refresh token in a body.
  const platformFor = (c: Context) =>
    resolveClientPlatform({
      claimed: getClientPlatform((n) => c.req.header(n)),
      // Plan 4.6: a refresh token that arrived as a cookie leaves only
      // as a cookie. A request that carries one is a browser whatever
      // the client claims, which is what stops a script from claiming
      // mobile and walking away with the token in a body.
      hasRefreshCookie: Boolean(getCookie(c, REFRESH_COOKIE)),
      origin: c.req.header("origin"),
    });
  const app = new OpenAPIHono({ defaultHook: authValidationHook });
  // Input limit (6B), same rule and same status as the sign-in routes.
  app.use(
    bodyLimit({
      maxSize: authPolicy.requestBodyMaxBytes,
      onError: (c) =>
        c.json(
          errorBody(AuthErrorCode.VALIDATION_ERROR, c.req.header("accept-language") ?? null),
          413,
        ),
    }),
  );

  app.openapi(signUpRoute, async (c) => {
    // Plan 4.6: this route sets an auth cookie, so it checks its Origin
    // exactly as sign-in does.
    if (originRefused(c, options.allowedOrigins)) {
      return c.json(
        errorBody(AuthErrorCode.INVALID_CREDENTIALS, c.req.header("accept-language") ?? null),
        403,
      );
    }
    const { verificationToken, identifier, password } = c.req.valid("json");
    const platform = platformFor(c);
    const result = await service.signUp({
      verificationToken,
      identifier,
      password,
      platform,
      ip: clientIp(c),
      userAgent: c.req.header("user-agent") ?? null,
      requestId: c.req.header("x-request-id") ?? null,
    });
    if (!result.ok) return respondError(c, result);
    if (platform === "web") {
      setRefreshTokenCookie(c, result.data.refreshToken, options);
      // Same rule as sign-in: a web body never carries the refresh token.
      const body = { ...result.data, refreshToken: undefined };
      return c.json(body, 201);
    }
    return c.json(result.data, 201);
  });

  return app;
}
