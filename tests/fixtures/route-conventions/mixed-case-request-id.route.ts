// Fixture: reads the request id header with mixed-case spelling. The rule must
// still bite, because headers are case-insensitive.
import { createRoute } from "@avuny/zod"
import { globalErrorResponses, jsonError, jsonOk } from "@avuny/hono"

const id = (c: { req: { header: (name: string) => string | undefined } }) =>
  c.req.header("X-Request-Id")

export const route = createRoute({
  method: "get",
  path: "/auth/example",
  responses: {
    200: jsonOk("OK", { type: "object" }),
    400: jsonError("Bad request", ["VALIDATION_ERROR"]),
    ...globalErrorResponses,
  },
})
void id
