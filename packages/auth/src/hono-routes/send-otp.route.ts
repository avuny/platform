import { createRoute } from "@hono/zod-openapi";
import {
  apiValidationErrorSchema,
  authErrorSchema,
  sendOtpRequestSchema,
  sendOtpResponseSchema,
} from "../contracts.js";
import type { AuthRouter } from "./route-deps.js";
import type { OtpRouteDeps } from "./otp-route-deps.js";

// OTP routes (plan 4.4, ruling §2.3: send after the response). The
// shape a client sees is the contract's, not this file's: 202 with the
// challenge and never the code.
const sendOtpRoute = createRoute({
  method: "post",
  path: "/auth/send-otp",
  operationId: "sendOtp",
  tags: ["auth"],
  summary: "Send a one-time code",
  request: {
    body: { content: { "application/json": { schema: sendOtpRequestSchema } } },
  },
  responses: {
    202: {
      description: "Challenge created",
      content: { "application/json": { schema: sendOtpResponseSchema } },
    },
    422: {
      description: "Validation failed",
      content: { "application/json": { schema: apiValidationErrorSchema } },
    },
    429: {
      description: "Rate limited or resend too soon",
      content: { "application/json": { schema: authErrorSchema } },
    },
  },
});

export function registerSendOtpRoute(app: AuthRouter, deps: OtpRouteDeps) {
  const { service, options, schedule, clientIp, respondError } = deps;
  app.openapi(sendOtpRoute, async (c) => {
    const { identifier } = c.req.valid("json");
    const purpose = options.purpose ?? "SIGN_UP";
    const ip = clientIp(c);
    const userAgent = c.req.header("user-agent") ?? null;
    const requestId = c.req.header("x-request-id") ?? null;

    const issued = await service.issue({
      purpose, identifier, ip, userAgent, requestId,
    });
    // Identical answers for known and unknown identifiers (plan 4.4):
    // the response is built from the challenge alone, and it is the same
    // 202 shape whether or not an account exists, because the service
    // never looks an account up.
    if (!issued.ok) return respondError(c, issued);

    const body = {
      challengeId: issued.data.challengeId,
      expiresAt: issued.data.expiresAt,
      resendAvailableAt: issued.data.resendAvailableAt,
    };

    // Delivery after the response (ruling §2.3): the code leaves through
    // the delivery port, and a failure voids the challenge and records a
    // failure rather than a send.
    schedule(async () => {
      // The delivery call and the audit are separate steps: a failure to
      // write the audit must not void a code that did arrive.
      try {
        await options.delivery.send({
          to: issued.data.identifier,
          code: issued.data.code,
          purpose,
          ...(options.lang ? { lang: options.lang } : {}),
        });
      } catch {
        await service.failSend({
          challengeId: issued.data.challengeId, purpose,
          identifier: issued.data.identifier, ip, userAgent, requestId,
        });
        return;
      }
      await service.confirmSent({
        challengeId: issued.data.challengeId, purpose,
        identifier: issued.data.identifier, ip, userAgent, requestId,
      });
    });

    return c.json(body, 202);
  });
}
