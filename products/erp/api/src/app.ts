import {
  createAuthService, createIdentifierService, createIssuanceService, createOtpService,
  createResetService, createSignUpService,
  type AuthDeps, type AuthService, type IdentifierService, type OtpDelivery,
  type OtpKeys, type OtpService, type OtpStore, type ResetService,
  type SignUpService, type SignUpStore,
} from "@avuny/auth";
import type {
  AuthRoutesOptions, OtpRoutesOptions,
} from "@avuny/auth/hono";
import type { OpenAPIHono } from "@hono/zod-openapi";
import { swaggerUI } from "@hono/swagger-ui";
import {
  BEARER_AUTH,
  bearerAuthScheme,
  createOpenAPIRouter,
  requestLogger,
} from "@avuny/hono";
import type { Logger } from "@avuny/logger";
import { assertNoMountOverrides, moduleMounts } from "./modules/index.js";

// Composition root wiring (books apps/server cleaned: app factory
// separate from the server entry, modules mounted explicitly).
// Hono OpenAPI like books (Khaled 2026-12-22): createRoute
// definitions on OpenAPIHono, /openapi.json + /docs swagger UI.
// Router/validation from @avuny/hono (issue #174); the OpenAPI
// document is built once at app creation and served as constant
// bytes, never per request in the Worker (books #1641).
// Auth errors carry code + stable message key; this api's intl
// layer owns en/ar catalogues and fills `msg` per request locale.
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
   * validated config, #162). When present it is the one requestLogger
   * uses — never the import-time singleton. When absent the mount
   * still happens and the middleware's own default (the singleton)
   * applies: a host that passes no logger gets a request id, a logger
   * child on the context and the completion line, rather than a silent
   * gap (#310).
   */
  logger?: Logger;
}

export interface ErpApiApp {
  app: OpenAPIHono;
  auth: AuthService;
  /** Present only when OTP/sign-up deps were mounted. */
  otp?: OtpService;
  signUp?: SignUpService;
  /**
   * S3 account management (issue #12), present on the same condition as the
   * OTP mount: a reset is authorised by a forgotten-password proof, so without
   * the proof keys there is nothing to verify and the routes are not mounted.
   */
  reset?: ResetService;
  identifiers?: IdentifierService;
  /** #383: proof issuance, present on the same condition as the account routes. */
  issuance?: ReturnType<typeof createIssuanceService>;
}

export function createErpApiApp(
  authDeps: AuthDeps,
  routeOptions: Omit<AuthRoutesOptions, "translateError"> = {},
  otpSignUpDeps?: ErpApiOtpSignUpDeps,
  options: ErpApiAppOptions = {},
): ErpApiApp {
  const auth = createAuthService(authDeps);
  const app = createOpenAPIRouter();
  // The bearer scheme the protected routes declare (#424), registered once
  // by the composition root so the document names the authentication
  // boundary the runtime enforces.
  app.openAPIRegistry.registerComponent(
    "securitySchemes",
    BEARER_AUTH,
    bearerAuthScheme(),
  );
  // Mounted unconditionally (#310). The guard that used to sit here
  // (`if (options.logger)`) meant a host that passed no logger got no
  // requestLogger at all: no `x-request-id`, no `c.set("logger", …)`,
  // no completion line, and nothing that failed. The middleware
  // already defaults to the import-time singleton, so the guard bought
  // nothing but the gap.
  app.use("*", requestLogger(options.logger));
  let otp: ReturnType<typeof createOtpService> | undefined;
  let signUp: ReturnType<typeof createSignUpService> | undefined;
  let reset: ReturnType<typeof createResetService> | undefined;
  let identifiers: ReturnType<typeof createIdentifierService> | undefined;
  let issuance: ReturnType<typeof createIssuanceService> | undefined;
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
    // S3 account management (issue #12). The reset service needs the OTP
    // proof secret and the identifier service needs the access-token keys the
    // session was minted with, which is why both live inside this block: the
    // routes exist exactly when the credentials they verify exist.
    reset = createResetService({
      store: authDeps.store,
      keys: {
        otpSecret: otpSignUpDeps.keys.otpSecret,
        keyVersion: otpSignUpDeps.keys.keyVersion,
        proofSecret: otpSignUpDeps.keys.proofSecret,
        proofKid: otpSignUpDeps.keys.proofKid,
      },
      now: otpSignUpDeps.now,
    });
    // #383: issuance is what makes the account endpoints reachable at all.
    // Without it the mount could issue SIGN_UP proofs only, so no client could
    // obtain the FORGET_PASSWORD proof a reset redeems or the session-bound
    // REAUTHENTICATE proof a removal requires.
    issuance = createIssuanceService({
      otp,
      store: authDeps.store,
      delivery: otpSignUpDeps.delivery,
      ...(otpSignUpDeps.scheduleAfterResponse
        ? { schedule: otpSignUpDeps.scheduleAfterResponse }
        : {}),
    });
    identifiers = createIdentifierService({
      store: authDeps.store,
      keys: {
        keyVersion: otpSignUpDeps.keys.keyVersion,
        proofSecret: otpSignUpDeps.keys.proofSecret,
        proofKid: otpSignUpDeps.keys.proofKid,
        identifierHmacKey: authDeps.keys.identifierHmacKey,
        accessTokenKey: authDeps.keys.accessTokenKey,
        accessTokenKid: authDeps.keys.accessTokenKid,
        accessTokenKeys: authDeps.keys.accessTokenKeys,
      },
      now: otpSignUpDeps.now,
    });
  }
  // Module mount block (issue #174): modules mount only through
  // the registry in src/modules/index.ts; the guard refuses a
  // duplicate mount that would override an earlier module.
  assertNoMountOverrides(moduleMounts);
  for (const moduleMount of moduleMounts) {
    moduleMount.mount(app, {
      auth,
      routeOptions,
      otp,
      signUp,
      reset,
      identifiers,
      issuance,
      otpRouteOptions: otpSignUpDeps
        ? {
            delivery: otpSignUpDeps.delivery,
            scheduleAfterResponse: otpSignUpDeps.scheduleAfterResponse,
          }
        : undefined,
    });
  }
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
  return { app, auth, otp, signUp, reset, identifiers, issuance };
}
