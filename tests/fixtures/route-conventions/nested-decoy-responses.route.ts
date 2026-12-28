// Fixture: a nested object carries a valid-looking responses map inside the
// same createRoute call, before the route's own top-level map declares a
// status by hand. Only a direct property of the options object counts.
import { createRoute } from "@avuny/zod"
import { globalErrorResponses, jsonError, jsonOk } from "@avuny/hono"

export const route = createRoute({
  method: "get",
  path: "/auth/example",
  metadata: {
    responses: {
      200: jsonOk("OK", { type: "object" }),
      400: jsonError("Bad request", ["VALIDATION_ERROR"]),
      ...globalErrorResponses,
    },
  },
  responses: {
    200: { description: "declared by hand" },
    400: jsonError("Bad request", ["VALIDATION_ERROR"]),
    ...globalErrorResponses,
  },
})
