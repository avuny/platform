// Fixture for route-registry-plan (Q13 dry-run); declarations keep
// this file typecheck/lint-clean inside the api package program.
declare const mountAuthModuleRoutes: unknown;
declare const mountBillingModuleRoutes: unknown;
export const moduleMounts = [
  { name: "auth", mount: mountAuthModuleRoutes },
  { name: "billing", mount: mountBillingModuleRoutes },
];
