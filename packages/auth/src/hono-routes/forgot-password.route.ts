import { createRoute } from "@hono/zod-openapi";
import { getRequestId, globalErrorResponses, jsonError, jsonOk } from "@avuny/hono";
import {
  apiValidationErrorSchema,
  forgotPasswordRequestSchema,
  sendOtpResponseSchema,
} from "../contracts.js";
import { AuthErrorCode } from "../errors.js";
import {
  executionContextScheduler,
  type AccountRouteDeps,
  type AuthRouter,
} from "./route-deps.js";

// #383, the send half of the forgot-password flow. Public by design, like the
// reset it feeds: a caller who cannot sign in is exactly who needs it, so there
// is no bearer. The Origin check still applies because this is a write that
// puts a code in somebody's inbox.
//
// The answer is the same 202 for a registered and an unregistered identifier,
// because the issuance service never looks an account up. That is the
// anti-enumeration property, and it is structural rather than a promise in a
// comment: there is no branch here that could answer differently.
const forgotPasswordRoute = createRoute({
  method: "post",
  path: "/auth/password/forgot",
  operationId: "forgotPassword",
  tags: ["auth"],
  summary: "Send a forgotten-password code for an identifier",
  request: {
    body: {
      content: { "application/json": { schema: forgotPasswordRequestSchema } },
    },
  },
  responses: {
    202: jsonOk("Challenge created; the same answer whether or not an account exists", sendOtpResponseSchema),
    403: jsonError("Origin not allowed", [AuthErrorCode.INVALID_CREDENTIALS]),
    422: jsonError("Validation failed", [AuthErrorCode.VALIDATION_ERROR], apiValidationErrorSchema),
    429: jsonError("Rate limited or resend too soon", [
      AuthErrorCode.OTP_RATE_LIMITED,
      AuthErrorCode.OTP_RESEND_TOO_SOON,
    ]),
    ...globalErrorResponses,
  },
});

export function registerForgotPasswordRoute(app: AuthRouter, deps: AccountRouteDeps) {
  app.openapi(forgotPasswordRoute, async (c) => {
    if (deps.originRefused(c)) {
      return c.json(
        deps.errorBody(
          AuthErrorCode.INVALID_CREDENTIALS,
          c.req.header("accept-language") ?? null,
        ),
        403,
      );
    }
    const { identifier } = c.req.valid("json");
    // The validated context value, never the raw header: the request-id guard
    // checks this sink by name.
    const requestId = getRequestId(c);
    // The request's own waitUntil when the runtime has one, so the send
    // survives the response on a Worker (gate 8219804926, finding 1).
    const scheduler = executionContextScheduler(c);
    const result = await deps.issuance.sendForgotPassword({
      identifier,
      ip: deps.clientIp(c),
      userAgent: c.req.header("user-agent") ?? null,
      requestId,
      ...(scheduler ? { schedule: scheduler } : {}),
    });
    if (!result.ok) return deps.respondError(c, result);
    return c.json(result.data, 202);
  });
}
