// Fixture for route-registry-plan (Q13 dry-run); declarations keep
// this file typecheck/lint-clean inside the api package program.
declare const createRoute: (config: {
  method: string;
  path: string;
  operationId: string;
}) => unknown;
export const route = createRoute({ method: "get", path: "/billing/invoices/:invoiceId", operationId: "getInvoice" });
interface FixtureApp { openapi: (definition: unknown, handler: unknown) => void; use: (path: string, middleware: unknown) => void }
export function registerGetInvoiceRoute(app: FixtureApp): void {
  app.openapi(route, () => undefined);
}
