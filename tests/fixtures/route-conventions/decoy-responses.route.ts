// Fixture: an executable object with a valid-looking responses map sits above
// the route, and the route's own map declares a status by hand. The guard has
// to validate the map the route actually declares, not the first one it finds.
import { createRoute } from "@avuny/zod"
import { globalErrorResponses, jsonError, jsonOk } from "@avuny/hono"

const unrelated = {
  responses: {
    200: jsonOk("OK", { type: "object" }),
    400: jsonError("Bad request", ["VALIDATION_ERROR"]),
    ...globalErrorResponses,
  },
}

export const route = createRoute({
  method: "get",
  path: "/auth/example",
  responses: {
    200: { description: "declared by hand" },
    400: jsonError("Bad request", ["VALIDATION_ERROR"]),
    ...globalErrorResponses,
  },
})

export const alsoUnrelated = unrelated
