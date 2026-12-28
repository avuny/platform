// Fixture: the createRoute call declares no responses map at all, and an
// unrelated object above it carries a valid one. The missing map is the
// violation; the unrelated object must not stand in for it.
import { createRoute } from "@avuny/zod"
import { globalErrorResponses, jsonError, jsonOk } from "@avuny/hono"

const decoy = {
  responses: {
    200: jsonOk("OK", { type: "object" }),
    400: jsonError("Bad request", ["VALIDATION_ERROR"]),
    ...globalErrorResponses,
  },
}

export const route = createRoute({
  method: "get",
  path: "/auth/example",
})

export const alsoDecoy = decoy
