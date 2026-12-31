// Fixture for route-registry-plan (Q13 dry-run); declarations keep
// this file typecheck/lint-clean inside the api package program.
import { registerGetMeRoute } from "./get-me.route.js";
declare const createAuthRoutes: (deps: unknown) => unknown;
interface FixtureApp { route: (path: string, handler: unknown) => void; openapi: (definition: unknown, handler: unknown) => void; use: (path: string, middleware: unknown) => void }
export function mountAuthModuleRoutes(app: FixtureApp, deps: unknown): void {
  app.route("/", createAuthRoutes(deps));
  registerGetMeRoute(app);
}
