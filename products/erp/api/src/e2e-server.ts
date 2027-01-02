import { randomBytes } from "node:crypto";
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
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
//   point the capture sender at a real database. The variable
//   name alone is not proof of the target: the URL must pass the
//   strict local test-database boundary below (local host only,
//   test/e2e database name, no query string or fragment, no
//   percent-encoded pathname, no remote escape hatch) before any
//   Pool is constructed. The HTTP listener likewise binds
//   127.0.0.1 only, never all interfaces.
// - APP_ENV is forced to "test" and MESSAGE_SENDER_MODE to
//   "capture"; a conflicting inherited value refuses startup
//   instead of being silently overridden. parseEnv additionally
//   refuses capture outside development/test.
// - The four purpose secrets are generated fresh per boot,
//   unconditionally: inherited values are ignored, never reused,
//   so a leaked deployment secret in the parent environment (the
//   Playwright config passes process.env through) cannot make a
//   token minted here verify anywhere else. Generated secrets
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

// Strict local test-database boundary, mirroring
// packages/test-support/src/safe-database.ts: the strict form
// (assertLocalTestDatabase — local host only, no
// TEST_DB_ALLOW_REMOTE escape hatch for a writer whose safety
// claim is that it never touches anything live) combined with
// the dedicated-name rule (assertSafeTestDatabase — the database
// name must carry a test/e2e segment). Inlined rather than
// imported: @avuny/test-support is test-only ("never imported by
// production code", devDependency in erp/web) and this file
// builds into dist, so importing it here would make it a runtime
// dependency of the deployable api package. One deliberate
// tightening vs test-support: the docker-compose service name
// "postgres" is not accepted — loopback hosts only.
const LOCAL_TEST_DB_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

export function assertLocalE2eTestDatabase(connectionString: string): void {
  let url: URL;
  try {
    url = new URL(connectionString);
  } catch {
    throw new Error("e2e-server: TEST_DATABASE_URL is not a valid URL");
  }
  // No query string or fragment, ever — checked on the raw string
  // so even an empty "?" or "#" is refused. The pg driver
  // (pg-connection-string) copies query parameters into its
  // config before falling back to the authority hostname, so
  // postgres://...@localhost/avuny_e2e?host=db.example.com would
  // pass a hostname-only check yet connect to the remote host;
  // other parameters (port, sslmode, ...) can likewise override
  // the validated target. Rather than mirror the driver's
  // parameter semantics (duplicate keys, case variants, encoded
  // keys), this entry refuses the whole class: a local test
  // database needs no query parameters.
  if (
    url.search !== "" ||
    url.hash !== "" ||
    connectionString.includes("?") ||
    connectionString.includes("#")
  ) {
    throw new Error(
      "e2e-server: refusing to start: TEST_DATABASE_URL must not contain a query string or fragment (driver query parameters such as ?host= can override the validated local host)",
    );
  }
  if (!LOCAL_TEST_DB_HOSTS.has(url.hostname)) {
    throw new Error(
      `e2e-server: refusing to start: TEST_DATABASE_URL points at host "${url.hostname}", which is not a local test database host (localhost, 127.0.0.1 or ::1 only; TEST_DB_ALLOW_REMOTE does not apply to this entry)`,
    );
  }
  // No percent-encoding in the database name: this guard decoded
  // with decodeURIComponent while pg-connection-string uses
  // decodeURI, so an encoded reserved delimiter (for example
  // %2F or %3F) could make the checked name differ from the
  // driver's. A plain test/e2e name needs no encoding, and no
  // extra path segment either.
  const dbName = url.pathname.replace(/^\//, "");
  if (dbName.includes("%") || dbName.includes("/")) {
    throw new Error(
      `e2e-server: refusing to start against database "${dbName}": the name must be a single plain segment with no percent-encoded characters`,
    );
  }
  if (!/(^|[_-])(test|e2e)($|[_-])/i.test(dbName)) {
    throw new Error(
      `e2e-server: refusing to start against database "${dbName}": the name must contain a "test" or "e2e" segment (for example avuny_e2e)`,
    );
  }
}

/** Where the plaintext OTP sink may write: ignored test trees only. */
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..")
const OUTBOX_ROOTS = [
  join(REPO_ROOT, "products", "erp", "web", ".e2e"),
  join(REPO_ROOT, "products", "erp", "mobile", "e2e-capture", ".state"),
  join(REPO_ROOT, "capture-artifacts"),
]

/**
 * Resolve the outbox path canonically, then require it to sit inside one
 * of the gitignored test trees (or the OS temp directory). Resolution is
 * what makes this safe: `/tmp/../repo/x` and `.e2e/../../api/.env` are
 * rewritten before the containment test, so neither can pass. Owner
 * ruling: khni, platform #420 comment 8309182237 (2 Jan 2027) — the
 * sink is local/test only, documented, never default and never
 * production, and never at a tracked or shared path.
 */
export function resolveOutboxPath(requested?: string): string {
  const fallback = join(OUTBOX_ROOTS[0], "outbox.jsonl")
  if (!requested) return fallback
  const resolved = resolve(requested)
  const within = (root: string): boolean => {
    const rel = relative(root, resolved)
    return rel !== "" && !rel.startsWith("..") && !isAbsolute(rel)
  }
  if (!OUTBOX_ROOTS.some(within) && !within(resolve(tmpdir()))) {
    throw new Error(
      `e2e-server: refusing MESSAGE_OUTBOX_FILE "${requested}" (resolves to "${resolved}"): the plaintext OTP sink writes only inside the gitignored test trees or the OS temp directory`,
    )
  }
  return resolved
}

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
  // Boundary before composition: buildE2eEnv runs before
  // createWorkerApp constructs the Pool, so a refused target
  // never opens a connection.
  assertLocalE2eTestDatabase(testDatabaseUrl);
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
  // Unconditional generation: inherited purpose secrets are
  // ignored, never reused (see safety contract above).
  const secrets = Object.fromEntries(
    SECRET_NAMES.map((name) => [name, generateSecret()]),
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
    MESSAGE_OUTBOX_FILE: resolveOutboxPath(env.MESSAGE_OUTBOX_FILE),
    // The plaintext sink is off without an explicit opt-in (khni,
    // platform #420 comment 8309182237). This entry is test-only, so
    // it opts in for itself; the path rule still applies.
    MESSAGE_OUTBOX_OPT_IN: "true",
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
    // Loopback only: listen(port) without a host binds the
    // unspecified address (all interfaces), which would expose
    // this test API — account/session endpoints against the test
    // database — to the surrounding network.
    server.listen(port, "127.0.0.1", () => {
      server.removeListener("error", reject);
      resolve();
    });
  });
  const address = server.address();
  const listeningPort =
    address && typeof address === "object" ? address.port : port;
  console.log(
    `erp-api e2e server listening on http://127.0.0.1:${listeningPort} ` +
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
