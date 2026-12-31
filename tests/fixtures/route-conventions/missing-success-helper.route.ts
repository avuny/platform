// Fixture: declares its success response by hand instead of through the success helper.
import { createRoute } from "@avuny/zod"
import { globalErrorResponses, jsonError } from "@avuny/hono"

export const route = createRoute({
  method: "get",
  path: "/auth/example",
  responses: {
    200: { description: "OK", content: { "application/json": { schema: { type: "object" } } } },
    400: jsonError("Bad request", ["VALIDATION_ERROR"]),
    ...globalErrorResponses,
  },
})
