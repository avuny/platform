import { createRoute } from "@hono/zod-openapi";
import {
  BEARER_AUTH,
  getRequestId,
  globalErrorResponses,
  jsonError,
  jsonOk,
} from "@avuny/hono";
import {
  apiValidationErrorSchema,
  reAuthRequestSchema,
  sendOtpResponseSchema,
} from "../contracts.js";
import { AuthErrorCode } from "../errors.js";
import {
  executionContextScheduler,
  type AccountRouteDeps,
  type AuthRouter,
} from "./route-deps.js";

// #383, the issuance half of a sensitive action: a fresh re-authentication
// proof for THIS identity in THIS session. The bearer proves both, so neither
// is read from the body; the body only names which of the caller's own verified
// identifiers the code goes to, and the service refuses an identifier that is
// not theirs, is unverified, or does not exist, with one answer for all three.
export function registerReAuthRoute(app: AuthRouter, deps: AccountRouteDeps) {
  const { originGuard, requireAuth } = deps;
  const route = createRoute({
    method: "post",
    path: "/auth/re-auth",
    operationId: "reAuth",
    tags: ["auth"],
    summary: "Send a re-authentication code for the caller's own identifier",
    security: [{ [BEARER_AUTH]: [] }],
    middleware: [originGuard, requireAuth] as const,
    request: {
      body: {
        content: { "application/json": { schema: reAuthRequestSchema } },
      },
    },
    responses: {
      202: jsonOk("Challenge created", sendOtpResponseSchema),
      401: jsonError("Authentication required", [AuthErrorCode.UNAUTHENTICATED]),
      403: jsonError("Origin not allowed", [AuthErrorCode.INVALID_CREDENTIALS]),
      // One answer for "not yours", "not verified" and "no such identifier": a
      // different status for a foreign address would be an enumeration oracle.
      422: jsonError(
        "Identifier is not one of the caller's verified identifiers",
        [AuthErrorCode.VALIDATION_ERROR],
        apiValidationErrorSchema,
      ),
      429: jsonError("Rate limited or resend too soon", [
        AuthErrorCode.OTP_RATE_LIMITED,
        AuthErrorCode.OTP_RESEND_TOO_SOON,
      ]),
      ...globalErrorResponses,
    },
  });

  app.openapi(route, async (c) => {
    const user = c.get("user");
    const { identifier } = c.req.valid("json");
    // The validated context value, never the raw header: the request-id guard
    // checks this sink by name.
    const requestId = getRequestId(c);
    const scheduler = executionContextScheduler(c);
    const result = await deps.issuance.sendReAuth({
      caller: user,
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
