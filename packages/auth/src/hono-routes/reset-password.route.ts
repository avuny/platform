import { createRoute } from "@hono/zod-openapi";
import { getRequestId, globalErrorResponses, jsonError, jsonOk } from "@avuny/hono";
import {
  apiValidationErrorSchema,
  resetPasswordRequestSchema,
  resetPasswordResponseSchema,
} from "../contracts.js";
import { AuthErrorCode } from "../errors.js";
import type { AccountRouteDeps, AuthRouter } from "./route-deps.js";

// S3 criterion 1, the HTTP half of "reset revokes all" (issue #12): the
// forgotten-password proof the OTP flow issued is redeemed here, and every
// session the identity holds ends in the same transaction.
//
// Public by design - a caller who cannot sign in is exactly who needs it - so
// there is no bearer token. What stands in for authentication is the proof: it
// exists only for an identifier the OTP send accepted, it carries its purpose,
// and the service refuses anything else. The Origin check still applies,
// because this is a write that ends sessions.
const resetPasswordRoute = createRoute({
  method: "post",
  path: "/auth/password/reset",
  operationId: "resetPassword",
  tags: ["auth"],
  summary: "Redeem a forgotten-password proof, set a new password and end every session",
  request: {
    body: {
      content: { "application/json": { schema: resetPasswordRequestSchema } },
    },
  },
  responses: {
    200: jsonOk("Password set; every session revoked", resetPasswordResponseSchema),
    // One answer for a proof that is absent, expired, mistyped, issued for
    // another purpose or overtaken by a password change: the caller either
    // holds a usable proof or nothing happens.
    400: jsonError("The verification token is not usable", [
      AuthErrorCode.VERIFICATION_TOKEN_INVALID,
    ]),
    403: jsonError("Origin not allowed", [AuthErrorCode.INVALID_CREDENTIALS]),
    // D-AUTH-05: the new password is validated before the proof is spent, so a
    // weak one costs the caller nothing and the same proof still works after.
    422: jsonError("Weak password", [AuthErrorCode.WEAK_PASSWORD], apiValidationErrorSchema),
    ...globalErrorResponses,
  },
});

export function registerResetPasswordRoute(app: AuthRouter, deps: AccountRouteDeps) {
  app.openapi(resetPasswordRoute, async (c) => {
    if (deps.originRefused(c)) {
      return c.json(
        deps.errorBody(
          AuthErrorCode.INVALID_CREDENTIALS,
          c.req.header("accept-language") ?? null,
        ),
        403,
      );
    }
    const body = c.req.valid("json");
    // The validated id the request logger published, never the raw header.
    const requestId = getRequestId(c);
    const result = await deps.reset.resetPassword({
      verificationToken: body.verificationToken,
      identifier: body.identifier,
      newPassword: body.newPassword,
      ip: deps.clientIp(c),
      userAgent: c.req.header("user-agent") ?? null,
      requestId,
    });
    if (!result.ok) return deps.respondError(c, result);
    return c.json(result.data, 200);
  });
}
