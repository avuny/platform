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
  changePasswordBodySchema,
  changePasswordResponseSchema,
} from "../contracts.js";
import { AuthErrorCode } from "../errors.js";
import type { AuthRouteDeps, AuthRouter } from "./route-deps.js";

// S3 criterion 1: change as a user action. Books' route is
// `PATCH /auth/password` with the current password in the body (037's
// originals, 8108701116), and books answers 403 when it is wrong -
// INVALID_CURRENT_PASSWORD, books-verbatim and immutable.
export function registerChangePasswordRoute(app: AuthRouter, deps: AuthRouteDeps) {
  const { service, respondError, clientIp, originGuard, requireAuth } = deps;
  const route = createRoute({
    method: "patch",
    path: "/auth/password",
    operationId: "changePassword",
    tags: ["auth"],
    summary: "Change the caller's password and revoke the other sessions",
    security: [{ [BEARER_AUTH]: [] }],
    // Tuple order is #424's acceptance only; no 403/401 precedence
    // approval is claimed for it (khni #420 8309182237; D-AUTH-13 separate).
    middleware: [originGuard, requireAuth] as const,
    request: {
      body: {
        content: {
          "application/json": { schema: changePasswordBodySchema },
        },
      },
    },
    responses: {
      200: jsonOk("Changed; other sessions revoked", changePasswordResponseSchema),
      401: jsonError("Authentication required", [AuthErrorCode.UNAUTHENTICATED]),
      403: jsonError("Current password wrong, or origin not allowed", [
        AuthErrorCode.INVALID_CURRENT_PASSWORD,
        AuthErrorCode.INVALID_CREDENTIALS,
      ]),
      422: jsonError(
        "Weak password",
        [AuthErrorCode.WEAK_PASSWORD],
        apiValidationErrorSchema,
      ),
      // The current-password check is throttled, so this operation can answer
      // 429 like sign-in does. It has to be declared: an undeclared status
      // never reaches the OpenAPI document, and then the generated client has
      // no shape for a refusal the service actually returns.
      429: jsonError("Too many attempts", [AuthErrorCode.TOO_MANY_ATTEMPTS]),
      ...globalErrorResponses,
    },
  });

  app.openapi(route, async (c) => {
    const user = c.get("user");
    const body = c.req.valid("json");
    const requestId = getRequestId(c);
    const result = await service.changePassword({
      caller: user,
      currentPassword: body.currentPassword,
      newPassword: body.newPassword,
      ip: clientIp(c),
      userAgent: c.req.header("user-agent") ?? null,
      requestId,
    });
    if (!result.ok) return respondError(c, result);
    return c.json(result.data, 200);
  });
}
