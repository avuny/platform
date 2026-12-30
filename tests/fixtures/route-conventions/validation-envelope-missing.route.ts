// Fixture: a route whose 422 can answer VALIDATION_ERROR but declares no
// validation envelope. The guard must fail it.
import { createRoute } from "@avuny/zod"
import { getRequestId, globalErrorResponses, jsonError, jsonOk } from "@avuny/hono"
import { AuthErrorCode } from "@avuny/auth"
import { RevokeSessionsResponse } from "@avuny/contracts"

export const removeIdentifierRoute = createRoute({
  method: "delete",
  path: "/auth/identifiers/{identifierId}",
  tags: ["auth"],
  request: {},
  responses: {
    200: jsonOk("Identifier removed", RevokeSessionsResponse),
    422: jsonError("Refused: the last sign-in method", [
      AuthErrorCode.LAST_IDENTIFIER,
      AuthErrorCode.VALIDATION_ERROR,
    ]),
    ...globalErrorResponses,
  },
})

export const handler = (c: never) => {
  const requestId = getRequestId(c)
  void requestId
}
