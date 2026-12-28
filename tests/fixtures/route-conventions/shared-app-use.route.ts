// Fixture: mounts per-route middleware with app.use() on a shared app.
import { createRoute } from "@avuny/zod"
import { globalErrorResponses, jsonError, jsonOk } from "@avuny/hono"

export const register = (app: { use: (path: string, fn: () => void) => void }) => {
  app.use("/auth/example", () => undefined)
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
