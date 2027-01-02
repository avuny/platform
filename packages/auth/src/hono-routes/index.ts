import { createOpenAPIRouter } from "@avuny/hono";
import { bodyLimit } from "hono/body-limit";
import { AuthErrorCode } from "../errors.js";
import { authPolicy } from "../rules.js";
import type { AuthService } from "../service.js";
import { registerChangePasswordRoute } from "./change-password.route.js";
import { registerListSessionsRoute } from "./list-sessions.route.js";
import { registerRefreshRoute } from "./refresh.route.js";
import { registerRevokeSessionRoute } from "./revoke-session.route.js";
import {
  createAuthRouteDeps,
  type AuthContextEnv,
  type AuthRoutesOptions,
} from "./route-deps.js";
import { registerSignInRoute } from "./sign-in.route.js";
import { registerSignOutRoute } from "./sign-out.route.js";
import { registerSignOutAllRoute } from "./sign-out-all.route.js";

export {
  createAuthRouteDeps,
  getClientIp,
  getClientPlatform,
  isIpLiteral,
  resolveClientPlatform,
  UNKNOWN_CLIENT_ADDRESS,
  type AuthContextEnv,
  type AuthenticatedUser,
  type AuthRouteDeps,
  type AuthRoutesOptions,
} from "./route-deps.js";
export {
  createAccountRoutes,
} from "./account-routes.js";
export { createOtpRoutes, type OtpRoutesOptions } from "./otp-routes.js";
export {
  createSignUpRoutes,
  type SignUpRoutesOptions,
} from "./sign-up.route.js";

// Standalone auth routes (plan 5.1), Hono OpenAPI like books
// apps/server (Khaled 2026-12-22): createRoute definitions with
// operationId/tags/summary/request/responses on the @avuny/hono
// router (issue #174), never plain hono. One route per
// *.route.ts file; this factory only wires deps and mounts them,
// in the original registration order. Cookie in, cookie out
// (plan 4.6). Client IP/platform/cookie handling ported from
// books auth/shell/cookie.helper.ts (D-0005).
export function createAuthRoutes(
  service: AuthService,
  options: AuthRoutesOptions = {},
) {
  const deps = createAuthRouteDeps(service, options);
  const app = createOpenAPIRouter<AuthContextEnv>();
  // Input limit (6B): an auth body is a few short fields, so anything
  // larger is refused before it is parsed. No new error code is invented
  // for this - the code set is books-verbatim - so the status carries the
  // meaning and the body keeps the shipped VALIDATION_ERROR code.
  app.use(
    bodyLimit({
      maxSize: authPolicy.requestBodyMaxBytes,
      onError: (c) =>
        c.json(
          deps.errorBody(
            AuthErrorCode.VALIDATION_ERROR,
            c.req.header("accept-language") ?? null,
          ),
          413,
        ),
    }),
  );
  registerSignInRoute(app, deps);
  registerRefreshRoute(app, deps);
  registerSignOutRoute(app, deps);
  registerListSessionsRoute(app, deps);
  registerRevokeSessionRoute(app, deps);
  registerSignOutAllRoute(app, deps);
  registerChangePasswordRoute(app, deps);
  return app;
}
