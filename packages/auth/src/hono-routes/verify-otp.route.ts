import { createRoute } from "@hono/zod-openapi";
import {
  apiValidationErrorSchema,
  authErrorSchema,
  verifyOtpRequestSchema,
  verifyOtpResponseSchema,
} from "../contracts.js";
import type { AuthRouter } from "./route-deps.js";
import type { OtpRouteDeps } from "./otp-route-deps.js";

const verifyOtpRoute = createRoute({
  method: "post",
  path: "/auth/verify-otp",
  operationId: "verifyOtp",
  tags: ["auth"],
  summary: "Verify a one-time code and receive a proof",
  request: {
    body: { content: { "application/json": { schema: verifyOtpRequestSchema } } },
  },
  responses: {
    200: {
      description: "Verified",
      content: { "application/json": { schema: verifyOtpResponseSchema } },
    },
    400: {
      description: "Invalid or expired code",
      content: { "application/json": { schema: authErrorSchema } },
    },
    422: {
      description: "Validation failed",
      content: { "application/json": { schema: apiValidationErrorSchema } },
    },
    429: {
      description: "Attempts exceeded",
      content: { "application/json": { schema: authErrorSchema } },
    },
  },
});

export function registerVerifyOtpRoute(app: AuthRouter, deps: OtpRouteDeps) {
  const { service, clientIp, respondError } = deps;
  app.openapi(verifyOtpRoute, async (c) => {
    const { challengeId, code } = c.req.valid("json");
    const result = await service.verify({
      challengeId, code,
      ip: clientIp(c),
      userAgent: c.req.header("user-agent") ?? null,
      requestId: c.req.header("x-request-id") ?? null,
    });
    if (!result.ok) return respondError(c, result);
    return c.json(result.data, 200);
  });
}
