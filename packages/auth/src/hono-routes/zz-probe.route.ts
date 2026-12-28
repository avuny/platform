// Probe for the route-convention guard wiring (not for merge): valid
// TypeScript that violates exactly one convention - the 200 status is
// declared by hand instead of with jsonOk() - so CI must fail at the
// route-convention guard step and nowhere earlier. No imports, so the
// build and typecheck steps stay green.
const globalErrorResponses = {
  500: { description: "server" },
}

export const route = {
  method: "get",
  path: "/auth/zz-probe",
  responses: {
    200: { description: "declared by hand" },
    ...globalErrorResponses,
  },
}
