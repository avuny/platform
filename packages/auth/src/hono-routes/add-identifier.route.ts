import { createRoute } from "@hono/zod-openapi";
import { getRequestId, globalErrorResponses, jsonError, jsonOk } from "@avuny/hono";
import {
  addIdentifierHeadersSchema,
  addIdentifierRequestSchema,
  addIdentifierResponseSchema,
  apiValidationErrorSchema,
} from "../contracts.js";
import { AuthErrorCode } from "../errors.js";
import { bearerToken, type AccountRouteDeps, type AuthRouter } from "./route-deps.js";

// S3 criterion: "sensitive actions refused without fresh re-auth", in the
// direction the plan's removal criterion does not cover (issue #12).
//
// Adding a sign-in method is as sensitive as removing one: it is how a caller
// who already holds a session would keep that access after a password change,
// a revocation or a reset. So it takes the same two credentials, and they are
// different credentials. The bearer token says who is calling; the
// re-authentication proof in `x-reauth-proof` says the caller proved themselves
// recently, and it is bound to this identity and to this session, so a proof
// earned on one device cannot be spent from another.
//
// The row this creates is unverified: owner-approved policy, the register at
// #420 comment 8253385924 section 3B (recorded as D-AUTH-11 in the divergence
// log). It cannot sign in or reset until a verify step sets verified_at, and
// the response says `verified: false` rather than implying the method already
// works.
const addIdentifierRoute = createRoute({
  method: "post",
  path: "/auth/identifiers",
  operationId: "addIdentifier",
  tags: ["auth"],
  summary: "Add a sign-in method, stored unverified, behind a fresh re-authentication proof",
  request: {
    // A proof is a credential, so it travels in a header and never in a body a
    // proxy or an access log records.
    headers: addIdentifierHeadersSchema,
    body: {
      content: { "application/json": { schema: addIdentifierRequestSchema } },
      required: true,
    },
  },
  responses: {
    201: jsonOk("Added, unverified", addIdentifierResponseSchema),
    400: jsonError("The re-authentication proof is not usable", [
      AuthErrorCode.VERIFICATION_TOKEN_INVALID,
    ]),
    401: jsonError("Authentication required", [AuthErrorCode.UNAUTHENTICATED]),
    403: jsonError("Origin not allowed", [AuthErrorCode.INVALID_CREDENTIALS]),
    // A duplicate is no longer a 422: it answers the success shape, because a
    // distinct status there is an enumeration oracle (review P1 at 2daffd5d).
    // What is left here is a value that cannot be an identifier at all, and the
    // plan's ceiling of four identifiers per identity.
    422: jsonError(
      "Refused: the identifier is not usable, or the identity already holds four",
      [AuthErrorCode.VALIDATION_ERROR],
      apiValidationErrorSchema,
    ),
    // The account router's bodyLimit refuses an oversized body before parsing
    // (account-routes.ts), answering this same error shape with
    // VALIDATION_ERROR; declared so the contract names every status the
    // runtime can answer (gate finding 3 on PR #403).
    413: jsonError("Request body too large", [AuthErrorCode.VALIDATION_ERROR]),
    ...globalErrorResponses,
  },
});

export function registerAddIdentifierRoute(app: AuthRouter, deps: AccountRouteDeps) {
  app.openapi(addIdentifierRoute, async (c) => {
    if (deps.originRefused(c)) {
      return c.json(
        deps.errorBody(
          AuthErrorCode.INVALID_CREDENTIALS,
          c.req.header("accept-language") ?? null,
        ),
        403,
      );
    }
    const body = c.req.valid("json");
    // The validated id the request logger published, never the raw header.
    const requestId = getRequestId(c);
    const headers = c.req.valid("header");
    const result = await deps.identifiers.addIdentifier({
      accessToken: bearerToken(c.req.header("authorization")),
      identifier: body.identifier,
      reauthProof: headers["x-reauth-proof"],
      ip: deps.clientIp(c),
      userAgent: c.req.header("user-agent") ?? null,
      requestId,
    });
    if (!result.ok) return deps.respondError(c, result);
    return c.json(result.data, 201);
  });
}
