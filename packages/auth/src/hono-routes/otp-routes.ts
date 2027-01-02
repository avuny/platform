import { createOpenAPIRouter } from "@avuny/hono";
import { bodyLimit } from "hono/body-limit";
import { AuthErrorCode } from "../errors.js";
import type { OtpService } from "../otp/service.js";
import { authPolicy } from "../rules.js";
import type { AuthContextEnv } from "./route-deps.js";
import {
  createOtpRouteDeps,
  type OtpRoutesOptions,
} from "./otp-route-deps.js";
import { registerSendOtpRoute } from "./send-otp.route.js";
import { registerVerifyOtpRoute } from "./verify-otp.route.js";

export type { OtpRoutesOptions } from "./otp-route-deps.js";

// OTP routes (plan 4.4): factory mounts one route file per endpoint
// (issue #174); behaviour and paths unchanged from otp/routes.ts.
export function createOtpRoutes(service: OtpService, options: OtpRoutesOptions) {
  const deps = createOtpRouteDeps(service, options);
  const app = createOpenAPIRouter<AuthContextEnv>();
  // Input limit (6B), same rule and same status as the sign-in routes.
  app.use(
    bodyLimit({
      maxSize: authPolicy.requestBodyMaxBytes,
      onError: (c) =>
        c.json(
          deps.errorBody(AuthErrorCode.VALIDATION_ERROR, c.req.header("accept-language") ?? null),
          413,
        ),
    }),
  );
  registerSendOtpRoute(app, deps);
  registerVerifyOtpRoute(app, deps);
  return app;
}
