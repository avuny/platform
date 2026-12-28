// Fixture: declares an inline body schema through a barrel-imported alias.
import { schema } from "./barrel-zod.js"
import { createRoute } from "@avuny/zod"
import { globalErrorResponses, jsonError, jsonOk } from "@avuny/hono"

export const route = createRoute({
  method: "post",
  path: "/auth/example",
  request: {
    body: { content: { "application/json": { schema: schema.object({ email: schema.string() }) } } },
  },
  responses: {
    200: jsonOk("OK", schema.object({ ok: schema.boolean() })),
    400: jsonError("Bad request", ["VALIDATION_ERROR"]),
    ...globalErrorResponses,
  },
})
