// Fixture for route-registry-plan (Q13 dry-run); declarations keep
// this file typecheck/lint-clean inside the api package program.
import { registerGetProfileRoute } from "./get-profile.route.js";
interface FixtureApp { openapi: (definition: unknown, handler: unknown) => void; use: (path: string, middleware: unknown) => void }
export function mountProfileModuleRoutes(app: FixtureApp): void {
  registerGetProfileRoute(app);
}
