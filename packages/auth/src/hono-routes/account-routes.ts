import { createOpenAPIRouter } from "@avuny/hono";
import { bodyLimit } from "hono/body-limit";
import { AuthErrorCode } from "../errors.js";
import type { IdentifierService } from "../identifiers/service.js";
import type { IssuanceService } from "../issuance/service.js";
import type { ResetService } from "../reset/service.js";
import { authPolicy } from "../rules.js";
import { registerAddIdentifierRoute } from "./add-identifier.route.js";
import { registerForgotPasswordRoute } from "./forgot-password.route.js";
import { registerReAuthRoute } from "./re-auth.route.js";
import { registerRemoveIdentifierRoute } from "./remove-identifier.route.js";
import { registerResetPasswordRoute } from "./reset-password.route.js";
import type { AuthService } from "../service.js";
import {
  createAccountRouteDeps,
  type AuthContextEnv,
  type AuthRoutesOptions,
} from "./route-deps.js";

// S3 account-management routes (issue #12), mounted apart from the sign-in
// family because they need different services: reset redeems an OTP proof and
// identifier removal checks a session-bound re-authentication proof. The
// factory takes the two services the composition root built; it constructs
// nothing and reads no configuration of its own.
export function createAccountRoutes(
  auth: AuthService,
  reset: ResetService,
  identifiers: IdentifierService,
  issuance: IssuanceService,
  options: AuthRoutesOptions = {},
) {
  const deps = createAccountRouteDeps(auth, reset, identifiers, issuance, options);
  const app = createOpenAPIRouter<AuthContextEnv>();
  // Same input limit as the sign-in family (6B): both bodies are a few short
  // fields, so anything larger is refused before it is parsed. No new error
  // code is invented for it - the code set is books-verbatim - so the status
  // carries the meaning and the body keeps the shipped VALIDATION_ERROR code.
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
  registerForgotPasswordRoute(app, deps);
  registerResetPasswordRoute(app, deps);
  registerReAuthRoute(app, deps);
  registerAddIdentifierRoute(app, deps);
  registerRemoveIdentifierRoute(app, deps);
  return app;
}
