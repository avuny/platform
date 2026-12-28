// Fixture: a route file that follows every rule in the checklist.
import { createRoute } from "@avuny/zod"
import { getRequestId, globalErrorResponses, jsonError, jsonOk } from "@avuny/hono"
import { RevokeSessionsResponse } from "@avuny/contracts"

export const revokeSessionsRoute = createRoute({
  method: "post",
  path: "/auth/sessions/revoke",
  tags: ["auth"],
  request: {},
  responses: {
    200: jsonOk("Other sessions revoked", RevokeSessionsResponse),
    401: jsonError("Missing or invalid session", ["INVALID_CREDENTIALS"]),
    ...globalErrorResponses,
  },
})

export const handler = (c: never) => {
  const requestId = getRequestId(c)
  void requestId
}
