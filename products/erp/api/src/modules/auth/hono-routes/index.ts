import {
  createAccountRoutes,
  createAuthRouteDeps,
  createAuthRoutes,
  createOtpRoutes,
  createSignUpRoutes,
} from "@avuny/auth/hono";
import type { OpenAPIHono } from "@hono/zod-openapi";
import type { AuthModuleDeps } from "../deps.js";
import { translateAuthError } from "../../../intl/auth-messages.js";
import { registerGetMeRoute } from "./get-me.route.js";

/**
 * Mounts the auth module's routes in the same order the composition
 * root mounted them before issue #174 (auth, OTP, sign-up, /auth/me)
 * so routing and the OpenAPI snapshot are unchanged. Auth route
 * factories stay in `@avuny/auth/hono`; this host never forks them.
 */
export function mountAuthModuleRoutes(
  app: OpenAPIHono,
  deps: AuthModuleDeps,
): void {
  app.route(
    "/",
    createAuthRoutes(deps.auth, {
      translateError: translateAuthError,
      ...deps.routeOptions,
    }),
  );
  if (deps.otp && deps.otpRouteOptions) {
    app.route(
      "/",
      createOtpRoutes(deps.otp, {
        delivery: deps.otpRouteOptions.delivery,
        scheduleAfterResponse: deps.otpRouteOptions.scheduleAfterResponse,
        nodeEnv: deps.routeOptions.nodeEnv,
        translateError: translateAuthError,
      }),
    );
  }
  if (deps.signUp) {
    app.route(
      "/",
      createSignUpRoutes(deps.signUp, {
        ...deps.routeOptions,
        translateError: translateAuthError,
      }),
    );
  }
  if (deps.reset && deps.identifiers && deps.issuance) {
    app.route(
      "/",
      createAccountRoutes(deps.auth, deps.reset, deps.identifiers, deps.issuance, {
        ...deps.routeOptions,
        translateError: translateAuthError,
      }),
    );
  }
  // GET /auth/me is a protected route like the package eight (#424): its
  // middleware pair is built by the package deps factory from the same
  // options the auth routes mount with, and the route file only declares
  // it.
  const { originGuard, requireAuth } = createAuthRouteDeps(deps.auth, {
    translateError: translateAuthError,
    ...deps.routeOptions,
  });
  registerGetMeRoute(app, { originGuard, requireAuth });
}
