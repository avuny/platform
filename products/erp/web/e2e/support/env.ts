// Persisted-tier e2e environment (issue #83). The persisted spec
// runs only when TEST_DATABASE_URL is set (CI venue, B2); without
// it the spec skips with a named reason and the smoke tier stays
// DB-free and in-memory labelled.
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const webRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

export const apiPort = 4100;
export const apiOrigin =
  process.env.ERP_API_ORIGIN ?? `http://localhost:${apiPort}`;
// Playwright's webServer wait needs a URL that answers non-404: the
// erp/api app serves GET /health and 404s at /, so waiting on the
// bare origin would time out even with the API up (issue #83).
export const apiHealthUrl = `${apiOrigin.replace(/\/$/, "")}/health`;
export const outboxFile =
  process.env.MESSAGE_OUTBOX_FILE ?? join(webRoot, ".e2e", "outbox.jsonl");
export const persistedEnabled = Boolean(process.env.TEST_DATABASE_URL);

function assertLocal(url: string, label: string): void {
  const { hostname } = new URL(url);
  if (
    hostname !== "localhost" &&
    hostname !== "127.0.0.1" &&
    hostname !== "[::1]"
  ) {
    throw new Error(`persisted e2e refuses a non-local ${label}: ${url}`);
  }
}

export function assertLocalApi(origin: string): void {
  assertLocal(origin, "API origin");
}

// The browser base URL is guarded too: ERP_WEB_E2E_URL overrides
// baseURL and disables the configured webServer, so guarding only
// the API origin would let the persisted sign-up spec create real
// accounts on a remote site (issue #83, external review 8091448079).
export function assertLocalWeb(url: string): void {
  assertLocal(url, "web base URL");
}
