import {
  createAuthService, createOtpService, createSignUpService,
  type AuthDeps, type AuthService, type OtpDelivery, type OtpKeys,
  type OtpService, type OtpStore, type SignUpService, type SignUpStore,
} from "@avuny/auth";
import { authErrorMessageKey, authErrorSchema } from "@avuny/auth/contracts";
import {
  createAuthRoutes, createOtpRoutes, createSignUpRoutes,
  requireAuthFromHeader, type AuthRoutesOptions, type OtpRoutesOptions,
} from "@avuny/auth/hono";
import { createRoute, OpenAPIHono } from "@hono/zod-openapi";
import { swaggerUI } from "@hono/swagger-ui";
import { z } from "@avuny/zod";
import { requestLogger } from "@avuny/hono";
import type { Logger } from "@avuny/logger";
import { translateAuthError } from "./intl/auth-messages.js";

// Composition root wiring (books apps/server cleaned: app factory
// separate from the server entry, modules mounted explicitly).
// Hono OpenAPI like books (Khaled 2026-12-22): createRoute
// definitions on OpenAPIHono, /openapi.json + /docs swagger UI.
// Named dependency: @avuny/hono migration (issue #18) brings
// createOpenAPIRouter/handleResult and books' build-time generated
// OpenAPI document (constant bytes, never built per request in the
// Worker, books #1641); until then the document is built once at
// app creation and served as a constant string.
// Auth errors carry code + stable message key; this api's intl
// layer owns en/ar catalogues and fills `msg` per request locale.
const meRoute = createRoute({
  method: "get",
  path: "/auth/me",
  operationId: "getMe",
  tags: ["auth"],
  summary: "Get current signed-in identity",
  responses: {
    200: {
      description: "Current identity",
      content: {
        "application/json": {
          schema: z.object({ identityId: z.string(), sessionId: z.string() }),
        },
      },
    },
    401: {
      description: "Authentication required",
      content: { "application/json": { schema: authErrorSchema } },
    },
  },
});

/**
 * OTP + sign-up mount deps (issue #83, coordinator routing
 * 8027748805). Optional until the persisted store lands (Khaled
 * decision 1): without them the app serves sign-in only, exactly as
 * before. The sign-up service's access-token key/kid are taken from
 * `authDeps.keys`, never passed twice, so a sign-up session is
 * minted with the same key sign-in and `/auth/me` verify with.
 * Cookie/platform resolution stays in `@avuny/auth/hono`; this host
 * mounts the factories and never forks that logic.
 */
export interface ErpApiOtpSignUpDeps {
  otpStore: OtpStore;
  signUpStore: SignUpStore;
  delivery: OtpDelivery;
  keys: OtpKeys;
  scheduleAfterResponse?: OtpRoutesOptions["scheduleAfterResponse"];
  now?: () => Date;
}

/**
 * Validated-config booleans for the factory (issue #162 slice 7B,
 * programme #136 decision 2): consumers receive typed booleans from
 * `parseEnv`, never raw env strings. Fail-closed default: docs are
 * NOT served unless the entry passes `docsEnabled: true` from
 * validated config (`DOCS_ENABLED`, default false in the schema).
 */
export interface ErpApiAppOptions {
  docsEnabled?: boolean;
  /**
   * Logger constructed by the entry AFTER parseEnv (level from
   * validated config, #162). When present, requestLogger mounts
   * first with this logger injected — never the import-time
   * singleton. Absent in tests that do not assert logging.
   */
  logger?: Logger;
}

export interface ErpApiApp {
  app: OpenAPIHono;
  auth: AuthService;
  /** Present only when OTP/sign-up deps were mounted. */
  otp?: OtpService;
  signUp?: SignUpService;
}

export function createErpApiApp(
  authDeps: AuthDeps,
  routeOptions: Omit<AuthRoutesOptions, "translateError"> = {},
  otpSignUpDeps?: ErpApiOtpSignUpDeps,
  options: ErpApiAppOptions = {},
): ErpApiApp {
  const auth = createAuthService(authDeps);
  const app = new OpenAPIHono();
  if (options.logger) {
    app.use("*", requestLogger(options.logger));
  }
  app.route(
    "/",
    createAuthRoutes(auth, { translateError: translateAuthError, ...routeOptions }),
  );
  let otp: ReturnType<typeof createOtpService> | undefined;
  let signUp: ReturnType<typeof createSignUpService> | undefined;
  if (otpSignUpDeps) {
    otp = createOtpService({
      store: otpSignUpDeps.otpStore,
      keys: otpSignUpDeps.keys,
      now: otpSignUpDeps.now,
    });
    signUp = createSignUpService({
      store: otpSignUpDeps.signUpStore,
      keys: {
        ...otpSignUpDeps.keys,
        accessTokenKey: authDeps.keys.accessTokenKey,
        accessTokenKid: authDeps.keys.accessTokenKid,
      },
      now: otpSignUpDeps.now,
    });
    app.route(
      "/",
      createOtpRoutes(otp, {
        delivery: otpSignUpDeps.delivery,
        scheduleAfterResponse: otpSignUpDeps.scheduleAfterResponse,
        nodeEnv: routeOptions.nodeEnv,
        translateError: translateAuthError,
      }),
    );
    app.route(
      "/",
      createSignUpRoutes(signUp, {
        ...routeOptions,
        translateError: translateAuthError,
      }),
    );
  }
  app.openapi(meRoute, async (c) => {
    const result = await requireAuthFromHeader(
      auth,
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
    return c.json(result.data, 200);
  });
  app.get("/health", (c) => c.json({ ok: true }));

  // OpenAPI docs (books pattern), gated by validated config
  // (#162 7B): served only when the entry passes docsEnabled from
  // parseEnv (DOCS_ENABLED, default false). Ungated docs in every
  // environment was the fail-open default #136 names. When enabled,
  // the document is built once here and served as constant bytes.
  if (options.docsEnabled) {
    const openApiDocument = JSON.stringify(
      app.getOpenAPI31Document({
        openapi: "3.1.0",
        info: { title: "Avuny ERP API", version: "0.0.0" },
      }),
    );
    app.get("/openapi.json", (c) =>
      c.body(openApiDocument, 200, { "content-type": "application/json" }),
    );
    app.get("/docs", swaggerUI({ url: "/openapi.json" }));
  }
  return { app, auth, otp, signUp };
}
