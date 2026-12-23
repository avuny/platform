import { createRoute, OpenAPIHono, type Hook } from "@hono/zod-openapi";
import type { Context } from "hono";
import { z } from "@avuny/zod";
import {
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

// OTP routes (plan 4.4, ruling §2.3: send after the response). The
// shape a client sees is the contract's, not this file's: 202 with the
// challenge and never the code.
// Books @avuny/hono validationHook shape, same as ./hono.ts: 422 with
// the per-field issues. Local until @avuny/hono lands (issue #18).
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- books @avuny/hono Hook<any, any, any, any>
const validationHook: Hook<any, any, any, any> = (result, c) => {
  if (result.success) return undefined;
  return c.json(
    {
      success: false,
      type: "validation",
      code: "VALIDATION_ERROR",
      messageKey: authErrorMessageKey[AuthErrorCode.VALIDATION_ERROR],
      issues: result.error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      })),
    },
    authErrorHttpStatus[AuthErrorCode.VALIDATION_ERROR] as 422,
  );
};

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
      content: { "application/json": { schema: authErrorSchema } },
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
      content: { "application/json": { schema: authErrorSchema } },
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
  /** Books' purpose for this endpoint; sign-up is the default surface. */
  purpose?: "SIGN_UP" | "FORGET_PASSWORD";
  lang?: string;
  translateError?: (error: AuthErrorCode, acceptLanguage: string | null) => string;
}

export function createOtpRoutes(service: OtpService, options: OtpRoutesOptions) {
  const schedule = options.scheduleAfterResponse ?? ((task) => { void task(); });
  const clientIp = (c: Context) => {
    const ip = c.req.header("cf-connecting-ip")?.trim();
    if (ip) return ip;
    const forwarded = c.req.header("x-forwarded-for")?.split(",")[0]?.trim();
    return forwarded || null;
  };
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
  const app = new OpenAPIHono({ defaultHook: validationHook });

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
      try {
        await options.delivery.send({
          to: issued.data.identifier,
          code: issued.data.code,
          purpose,
          ...(options.lang ? { lang: options.lang } : {}),
        });
        await service.confirmSent({
          challengeId: issued.data.challengeId, purpose,
          identifier: issued.data.identifier, ip, userAgent, requestId,
        });
      } catch {
        await service.failSend({
          challengeId: issued.data.challengeId, purpose,
          identifier: issued.data.identifier, ip, userAgent, requestId,
        });
      }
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

export { z };
