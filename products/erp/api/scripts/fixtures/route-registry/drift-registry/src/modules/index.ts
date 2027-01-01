// Fixture for route-registry-plan (Q13 dry-run); declarations keep
// this file typecheck/lint-clean inside the api package program.
declare const mountAuthModuleRoutes: unknown;
declare const mountLegacyModuleRoutes: unknown;
export const moduleMounts = [
  { name: "auth", mount: mountAuthModuleRoutes },
  { name: "legacy", mount: mountLegacyModuleRoutes },
];
