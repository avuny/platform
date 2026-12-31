// Fixture for route-registry-plan (Q13 dry-run); declarations keep
// this file typecheck/lint-clean inside the api package program.
import { registerGetInvoiceRoute } from "./get-invoice.route.js";
import { registerListInvoicesRoute } from "./list-invoices.route.js";
interface FixtureApp { openapi: (definition: unknown, handler: unknown) => void; use: (path: string, middleware: unknown) => void }
export function mountBillingModuleRoutes(app: FixtureApp): void {
  registerGetInvoiceRoute(app);
  registerListInvoicesRoute(app);
}
