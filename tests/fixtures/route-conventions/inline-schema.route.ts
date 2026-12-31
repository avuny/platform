// Fixture: declares an inline body schema instead of a contract schema.
import { z } from "@avuny/zod"
import { createRoute } from "@avuny/zod"
import { globalErrorResponses, jsonError, jsonOk } from "@avuny/hono"

export const route = createRoute({
  method: "post",
  path: "/auth/example",
  request: {
    body: { content: { "application/json": { schema: z.object({ email: z.string() }) } } },
  },
  responses: {
    200: jsonOk("OK", z.object({ ok: z.boolean() })),
    400: jsonError("Bad request", ["VALIDATION_ERROR"]),
    ...globalErrorResponses,
  },
})
