import { createRoute, OpenAPIHono } from "@hono/zod-openapi";
import type { Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import {
  apiValidationErrorSchema,
  authErrorSchema,
  sendOtpRequestSchema,
  sendOtpResponseSchema,
  verifyOtpRequestSchema,
  verifyOtpResponseSchema,
} from "../contracts.js";
import {
  AuthErrorCode,
  authErrorMessageKey,
  authErrorHttpStatus,
  type AuthResult,
} from "../errors.js";
import type { OtpDelivery } from "./ports.js";
import type { OtpService } from "./service.js";
import { authValidationHook, getClientIp } from "../hono.js";
import { authPolicy } from "../rules.js";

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

export interface OtpRoutesOptions {
  delivery: OtpDelivery;
  /**
   * How the send is pushed after the response: Workers pass
   * `c.executionCtx.waitUntil`, tests pass a collector. The default runs
   * it detached, which is what a Node deployment does.
   */
  scheduleAfterResponse?: (task: () => Promise<void>) => void;
  /** Books config.NODE_ENV: the forwarded IP is read only outside production. */
  nodeEnv?: string;
  /** Books' purpose for this endpoint; sign-up is the default surface. */
  purpose?: "SIGN_UP" | "FORGET_PASSWORD";
  lang?: string;
  translateError?: (error: AuthErrorCode, acceptLanguage: string | null) => string;
}

export function createOtpRoutes(service: OtpService, options: OtpRoutesOptions) {
  const schedule = options.scheduleAfterResponse ?? ((task) => { void task(); });
  // Books #1685, shared with the sign-in routes rather than
  // re-implemented: cf-connecting-ip in production, XFF only outside
  // production, and a non-literal address becomes the fail-closed
  // sentinel so a rotating XFF cannot rotate the IP send cap.
  const clientIp = (c: Context) =>
    getClientIp((n) => c.req.header(n), options.nodeEnv) ?? null;
  const errorBody = (error: AuthErrorCode, acceptLanguage: string | null) => ({
    error,
    messageKey: authErrorMessageKey[error],
    msg: options.translateError?.(error, acceptLanguage) ?? authErrorMessageKey[error],
  });
  const respondError = (c: Context, result: AuthResult<unknown>) => {
    if (result.ok) throw new Error("respondError on a success");
    const status = authErrorHttpStatus[result.error];
    return c.json(errorBody(result.error, c.req.header("accept-language") ?? null), status as never);
  };
  const app = new OpenAPIHono({ defaultHook: authValidationHook });
  // Input limit (6B), same rule and same status as the sign-in routes.
  app.use(
    bodyLimit({
      maxSize: authPolicy.requestBodyMaxBytes,
      onError: (c) =>
        c.json(
          errorBody(AuthErrorCode.VALIDATION_ERROR, c.req.header("accept-language") ?? null),
          413,
        ),
    }),
  );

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

  return app;
}
