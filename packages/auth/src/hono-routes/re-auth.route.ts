import { createRoute } from "@hono/zod-openapi";
import { getRequestId, globalErrorResponses, jsonError, jsonOk } from "@avuny/hono";
import { reAuthRequestSchema, sendOtpResponseSchema } from "../contracts.js";
import { AuthErrorCode } from "../errors.js";
import { requireAuthFromHeader } from "./route-deps.js";
import type { AccountRouteDeps, AuthRouter } from "./route-deps.js";

// #383, the issuance half of a sensitive action: a fresh re-authentication
// proof for THIS identity in THIS session. The bearer proves both, so neither
// is read from the body; the body only names which of the caller's own verified
// identifiers the code goes to, and the service refuses an identifier that is
// not theirs, is unverified, or does not exist, with one answer for all three.
const reAuthRoute = createRoute({
  method: "post",
  path: "/auth/re-auth",
  operationId: "reAuth",
  tags: ["auth"],
  summary: "Send a re-authentication code for the caller's own identifier",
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
    422: jsonError("Identifier is not one of the caller's verified identifiers", [
      AuthErrorCode.VALIDATION_ERROR,
    ]),
    429: jsonError("Rate limited or resend too soon", [
      AuthErrorCode.OTP_RATE_LIMITED,
      AuthErrorCode.OTP_RESEND_TOO_SOON,
    ]),
    ...globalErrorResponses,
  },
});

export function registerReAuthRoute(app: AuthRouter, deps: AccountRouteDeps) {
  app.openapi(reAuthRoute, async (c) => {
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
    const caller = await requireAuthFromHeader(deps.auth, c.req.header("authorization"));
    if (!caller.ok) return deps.respondError(c, caller);
    const result = await deps.issuance.sendReAuth({
      accessToken: c.req.header("authorization")?.slice(7).trim() ?? "",
      identifier,
      ip: deps.clientIp(c),
      userAgent: c.req.header("user-agent") ?? null,
      requestId: getRequestId(c),
    });
    if (!result.ok) return deps.respondError(c, result);
    return c.json(result.data, 202);
  });
}
