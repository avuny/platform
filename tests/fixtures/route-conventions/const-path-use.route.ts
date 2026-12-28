// Fixture: mounts per-route middleware with the path held in a const.
import { createRoute } from "@avuny/zod"
import { globalErrorResponses, jsonError, jsonOk } from "@avuny/hono"

export const register = (shared: { use: (path: string, fn: () => void) => void }) => {
  const path = "/auth/example"
  shared.use(path, () => undefined)
}

export const route = createRoute({
  method: "get",
  path: "/auth/example",
  responses: {
    200: jsonOk("OK", { type: "object" }),
    400: jsonError("Bad request", ["VALIDATION_ERROR"]),
    ...globalErrorResponses,
  },
})
