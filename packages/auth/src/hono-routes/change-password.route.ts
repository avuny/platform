import { createRoute } from "@hono/zod-openapi";
import { z } from "@avuny/zod";
import { AuthErrorCode } from "../errors.js";
import { errorResponse, type AuthRouteDeps, type AuthRouter } from "./route-deps.js";

// S3 criterion 1: change as a user action. Books' route is
// `PATCH /auth/password` with the current password in the body (037's
// originals, 8108701116), and books answers 403 when it is wrong -
// INVALID_CURRENT_PASSWORD, books-verbatim and immutable.
const changePasswordRoute = createRoute({
  method: "patch",
  path: "/auth/password",
  operationId: "changePassword",
  tags: ["auth"],
  summary: "Change the caller's password and revoke the other sessions",
  request: {
    body: {
      content: {
        "application/json": {
          schema: z.object({
            currentPassword: z.string(),
            newPassword: z.string(),
          }),
        },
      },
    },
  },
  responses: {
    200: {
      description: "Changed; other sessions revoked",
      content: {
        "application/json": { schema: z.object({ revoked: z.number() }) },
      },
    },
    401: errorResponse("Authentication required"),
    403: errorResponse("Current password wrong, or origin not allowed"),
    422: errorResponse("Weak password"),
    // The current-password check is throttled, so this operation can answer
    // 429 like sign-in does. It has to be declared: an undeclared status
    // never reaches the OpenAPI document, and then the generated client has
    // no shape for a refusal the service actually returns.
    429: errorResponse("Too many attempts"),
  },
});

export function registerChangePasswordRoute(app: AuthRouter, deps: AuthRouteDeps) {
  const { service, errorBody, respondError, clientIp, originRefused } = deps;
  app.openapi(changePasswordRoute, async (c) => {
    // A write that changes a credential and ends other sessions checks
    // its Origin, like every other write that can end a session.
    if (originRefused(c)) {
      return c.json(
        errorBody(
          AuthErrorCode.INVALID_CREDENTIALS,
          c.req.header("accept-language") ?? null,
        ),
        403,
      );
    }
    const body = c.req.valid("json");
    const result = await service.changePassword({
      accessToken: (c.req.header("authorization") ?? "").replace(/^Bearer /, "").trim(),
      currentPassword: body.currentPassword,
      newPassword: body.newPassword,
      ip: clientIp(c),
      userAgent: c.req.header("user-agent") ?? null,
      requestId: c.req.header("x-request-id") ?? null,
    });
    if (!result.ok) return respondError(c, result);
    return c.json(result.data, 200);
  });
}
