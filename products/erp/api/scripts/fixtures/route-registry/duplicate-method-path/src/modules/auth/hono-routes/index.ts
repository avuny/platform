// Fixture for route-registry-plan (Q13 dry-run); declarations keep
// this file typecheck/lint-clean inside the api package program.
import { registerGetMeAgainRoute } from "./get-me-again.route.js";
import { registerGetMeRoute } from "./get-me.route.js";
interface FixtureApp { openapi: (definition: unknown, handler: unknown) => void; use: (path: string, middleware: unknown) => void }
export function mountAuthModuleRoutes(app: FixtureApp): void {
  registerGetMeAgainRoute(app);
  registerGetMeRoute(app);
}
