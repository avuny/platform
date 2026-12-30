import type { Context } from "hono";
import {
  AuthErrorCode,
  authErrorHttpStatus,
  authErrorMessageKey,
  type AuthResult,
} from "../errors.js";
import type { OtpDelivery } from "../otp/ports.js";
import type { OtpService } from "../otp/service.js";
import { getClientIp } from "./route-deps.js";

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

export interface OtpRouteDeps {
  service: OtpService;
  options: OtpRoutesOptions;
  schedule: (task: () => Promise<void>) => void;
  clientIp: (c: Context) => string | null;
  errorBody: (error: AuthErrorCode, acceptLanguage: string | null) => {
    error: AuthErrorCode;
    messageKey: string;
    msg: string;
  };
  // Generic so each handler keeps its exact OpenAPI typed-response union.
  respondError: <T>(c: Context, result: AuthResult<unknown>) => T;
}

export function createOtpRouteDeps(
  service: OtpService,
  options: OtpRoutesOptions,
): OtpRouteDeps {
  // Same rule as the issuance service: a detached task's rejection is an audit
  // write failing after the code has gone out, not a reason to end the process
  // (CodeRabbit at f283656, the identical default next door).
  const schedule =
    options.scheduleAfterResponse ??
    ((task) => {
      void task().catch(() => {});
    });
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
    return c.json(errorBody(result.error, c.req.header("accept-language") ?? null), status as never) as never;
  };
  return { service, options, schedule, clientIp, errorBody, respondError };
}
