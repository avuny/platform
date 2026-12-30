import { randomBytes } from "node:crypto";
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createWorkerApp } from "./index.js";

// E2E-only Node entry for the persisted Playwright tier (issue #83
// B3, lane #50 session proof): the deployable entry is the
// Cloudflare Worker in index.ts, but Playwright's webServer needs a
// plain process it can start, wait on (GET /health) and kill. This
// file is that process: a node:http adapter over the exact same
// composition root the Worker uses (createWorkerApp), no new
// dependency, no second app shape to drift.
//
// Run (after building this package and its closure):
//   ERP_API_E2E_COMMAND="node ../api/dist/e2e-server.js"
// from products/erp/web, with TEST_DATABASE_URL naming the test
// database. Listens on 4100 (erp/web e2e/support/env.ts apiPort),
// overridable via ERP_API_E2E_PORT.
//
// Safety contract — this entry can never become a production
// server by configuration drift:
// - TEST_DATABASE_URL is required and is the only database URL
//   read; DATABASE_URL is ignored, so a leaked deploy env cannot
//   point the capture sender at a real database.
// - APP_ENV is forced to "test" and MESSAGE_SENDER_MODE to
//   "capture"; a conflicting inherited value refuses startup
//   instead of being silently overridden. parseEnv additionally
//   refuses capture outside development/test.
// - The four purpose secrets are generated per boot unless the
//   harness provides them, so no test secret is committed and a
//   token minted here verifies nowhere else. Provided secrets
//   still pass through parseEnv (length, pairwise distinct).
// - MESSAGE_OUTBOX_FILE defaults to the erp/web persisted-tier
//   outbox (web/.e2e/outbox.jsonl, e2e/support/env.ts) so
//   waitForOtp sees capture-sink codes with no extra wiring.

export const E2E_API_PORT = 4100;

const SECRET_NAMES = [
  "ACCESS_TOKEN_SECRET",
  "IDENTIFIER_HMAC_SECRET",
  "OTP_SECRET",
  "PROOF_SECRET",
] as const;

export function buildE2eEnv(
  env: Record<string, string | undefined>,
  generateSecret: () => string = () => randomBytes(32).toString("hex"),
): Record<string, string> {
  const testDatabaseUrl = env.TEST_DATABASE_URL;
  if (!testDatabaseUrl) {
    throw new Error(
      "e2e-server: TEST_DATABASE_URL is required (the persisted tier test database); refusing to start without it",
    );
  }
  if (env.APP_ENV !== undefined && env.APP_ENV !== "test") {
    throw new Error(
      `e2e-server: APP_ENV must be unset or "test", got "${env.APP_ENV}"; this entry is test-only`,
    );
  }
  if (
    env.MESSAGE_SENDER_MODE !== undefined &&
    env.MESSAGE_SENDER_MODE !== "capture"
  ) {
    throw new Error(
      `e2e-server: MESSAGE_SENDER_MODE must be unset or "capture", got "${env.MESSAGE_SENDER_MODE}"; this entry never delivers real messages`,
    );
  }
  const secrets = Object.fromEntries(
    SECRET_NAMES.map((name) => [name, env[name] ?? generateSecret()]),
  );
  return {
    APP_ENV: "test",
    DATABASE_URL: testDatabaseUrl,
    ...secrets,
    ACCESS_TOKEN_KID: env.ACCESS_TOKEN_KID ?? "e2e-access-1",
    PROOF_KID: env.PROOF_KID ?? "e2e-proof-1",
    KEY_VERSION: env.KEY_VERSION ?? "1",
    // The persisted tier serves the web preview on 4173
    // (playwright.config.ts); the api origin check must allow it.
    ALLOWED_ORIGINS: env.ALLOWED_ORIGINS ?? "http://localhost:4173",
    MESSAGE_SENDER_MODE: "capture",
    MESSAGE_OUTBOX_FILE:
      env.MESSAGE_OUTBOX_FILE ??
      join(
        dirname(fileURLToPath(import.meta.url)),
        "..",
        "..",
        "web",
        ".e2e",
        "outbox.jsonl",
      ),
    LOG_LEVEL: env.LOG_LEVEL ?? "warn",
  };
}

export function resolveE2ePort(
  env: Record<string, string | undefined>,
): number {
  const raw = env.ERP_API_E2E_PORT;
  if (raw === undefined) return E2E_API_PORT;
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 0 || port > 65_535) {
    throw new Error(
      `e2e-server: ERP_API_E2E_PORT must be an integer 0-65535, got "${raw}"`,
    );
  }
  return port;
}

// Hop-by-hop / framing headers the adapter recomputes; forwarding
// them verbatim would corrupt the response (stale content-length)
// or the request. Set-Cookie is handled separately below: it must
// never be comma-joined into one header.
const STRIPPED_HEADERS = new Set([
  "connection",
  "content-length",
  "transfer-encoding",
]);

export type FetchHandler = (request: Request) => Promise<Response>;

/**
 * node:http -> fetch adapter. Request and response bodies are
 * buffered: e2e payloads are small JSON, and buffering keeps
 * Set-Cookie multiplicity and content-length exact without stream
 * plumbing. Not a general-purpose server adapter.
 */
export function createNodeFetchHandler(fetchHandler: FetchHandler) {
  return async (
    req: IncomingMessage,
    res: ServerResponse,
  ): Promise<void> => {
    try {
      const method = req.method ?? "GET";
      const headers = new Headers();
      for (const [name, value] of Object.entries(req.headers)) {
        if (value === undefined || STRIPPED_HEADERS.has(name)) continue;
        headers.set(name, Array.isArray(value) ? value.join(", ") : value);
      }
      let body: Buffer | undefined;
      if (method !== "GET" && method !== "HEAD") {
        const chunks: Buffer[] = [];
        for await (const chunk of req) {
          chunks.push(chunk as Buffer);
        }
        const buffered = Buffer.concat(chunks);
        body = buffered.length > 0 ? buffered : undefined;
      }
      const request = new Request(
        `http://${req.headers.host ?? "localhost"}${req.url ?? "/"}`,
        { method, headers, body },
      );
      const response = await fetchHandler(request);
      for (const [name, value] of response.headers) {
        if (name === "set-cookie" || STRIPPED_HEADERS.has(name)) continue;
        res.setHeader(name, value);
      }
      const cookies = response.headers.getSetCookie();
      if (cookies.length > 0) {
        res.setHeader("set-cookie", cookies);
      }
      res.writeHead(response.status);
      res.end(Buffer.from(await response.arrayBuffer()));
    } catch (error) {
      // Adapter failure, not an app response: log server-side,
      // answer a plain 500 with no internals.
      console.error("e2e-server: request adapter failed", error);
      if (!res.headersSent) {
        res.writeHead(500, { "content-type": "application/json" });
      }
      res.end(JSON.stringify({ ok: false }));
    }
  };
}

export async function startE2eServer(
  env: Record<string, string | undefined> = process.env,
): Promise<Server> {
  const e2eEnv = buildE2eEnv(env);
  const port = resolveE2ePort(env);
  const { app } = createWorkerApp(e2eEnv);
  const server = createServer(
    createNodeFetchHandler(async (request) =>
      app.fetch(request, e2eEnv, { waitUntil: () => undefined } as never),
    ),
  );
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, () => {
      server.removeListener("error", reject);
      resolve();
    });
  });
  const address = server.address();
  const listeningPort =
    address && typeof address === "object" ? address.port : port;
  console.log(
    `erp-api e2e server listening on http://localhost:${listeningPort} ` +
      `(APP_ENV=test, capture sender, outbox ${e2eEnv.MESSAGE_OUTBOX_FILE})`,
  );
  return server;
}

const isMainModule =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMainModule) {
  startE2eServer()
    .then((server) => {
      // Playwright stops webServer with SIGTERM; close cleanly so
      // the port is free for the next run.
      for (const signal of ["SIGTERM", "SIGINT"] as const) {
        process.once(signal, () => {
          server.close(() => process.exit(0));
        });
      }
    })
    .catch((error: unknown) => {
      // Startup refusal (missing TEST_DATABASE_URL, parseEnv naming
      // variables, port in use): print and exit non-zero so the
      // harness fails fast instead of waiting on /health.
      console.error(error instanceof Error ? error.message : error);
      process.exit(1);
    });
}
