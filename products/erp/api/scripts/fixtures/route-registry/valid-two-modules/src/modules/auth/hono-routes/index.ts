// Fixture for route-registry-plan (Q13 dry-run); declarations keep
// this file typecheck/lint-clean inside the api package program.
declare const createAuthRoutes: (deps: unknown) => unknown;
interface FixtureApp { route: (path: string, handler: unknown) => void }
export function mountAuthModuleRoutes(app: FixtureApp, deps: unknown): void {
  app.route("/", createAuthRoutes(deps));
}
