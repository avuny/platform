/**
 * Minimal Neon HTTP proxy shim for the S0 rig (no Docker on this VM).
 *
 * Books' DB client is Neon-HTTP-only (packages/db/src/client.ts): with host
 * db.localtest.me it POSTs {query, params} (or {queries:[...]}) to
 * http://db.localtest.me:<LOCAL_NEON_PROXY_PORT|4444>/sql and expects
 * {rows: [[rawText,...]], fields: [{name, dataTypeID}], rowCount, command}.
 * This shim serves exactly that against a plain local Postgres, using the
 * `postgres` package resolved from the books checkout (packages/db depends
 * on it) in raw mode, so values cross the wire as the same raw text the
 * real Neon proxy would return.
 *
 * Env:
 *   BOOKS_DIR            books checkout (default ~/workspace/books-test)
 *   PG_CONNECTION_STRING real Postgres URL (default postgres://postgres@127.0.0.1:55432/avuny_test)
 *   NEON_SHIM_PORT       listen port (default 4444)
 *
 * Test-only: binds 127.0.0.1, ignores credentials in Neon-Connection-String
 * (the local test Postgres uses trust auth). Never point it at real data.
 */
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { join } from "node:path";

const booksDir = process.env.BOOKS_DIR ?? join(homedir(), "workspace/books-test");
const requireFromBooks = createRequire(join(booksDir, "packages/db/package.json"));
const postgres = requireFromBooks("postgres");

const connectionString =
  process.env.PG_CONNECTION_STRING ?? "postgres://postgres@127.0.0.1:55432/avuny_test";
const port = Number(process.env.NEON_SHIM_PORT ?? 4444);
// The Neon driver sends every param as raw text and Postgres parses it in
// context (a jsonb param arrives as '{"a":1}' and stores an object).
// postgres.js instead serialises by inferred param type and would
// JSON-stringify that string again, storing a jsonb string scalar — a rig
// artifact, not books behaviour. Pass json/jsonb params through raw.
const rawJson = {
  to: 3802,
  from: [114, 3802],
  serialize: (x) => (typeof x === "string" ? x : JSON.stringify(x)),
  parse: (x) => JSON.parse(x),
};
const sql = postgres(connectionString, {
  max: 10,
  onnotice: () => {},
  types: { json: rawJson },
});

async function runOne({ query, params = [] }) {
  const bound = params.map((p) =>
    p === null || p === undefined ? null : typeof p === "string" ? p : JSON.stringify(p),
  );
  const result = await sql.unsafe(query, bound).raw();
  return {
    rows: result.map((row) => row.map((v) => (v === null ? null : v.toString("utf8")))),
    fields: (result.columns ?? []).map((c) => ({
      name: c.name,
      tableID: c.table ?? 0,
      columnID: c.number ?? 0,
      dataTypeID: c.type,
      dataTypeSize: -1,
      dataTypeModifier: -1,
      format: "text",
    })),
    rowCount: result.count ?? result.length,
    command: result.command ?? "",
  };
}

const server = createServer((req, res) => {
  if (req.method !== "POST" || !req.url.startsWith("/sql")) {
    res.writeHead(404, { "content-type": "application/json" });
    res.end(JSON.stringify({ message: "not found" }));
    return;
  }
  let body = "";
  req.on("data", (chunk) => (body += chunk));
  req.on("end", async () => {
    try {
      const parsed = JSON.parse(body);
      if (Array.isArray(parsed.queries)) {
        // Batch: run in one transaction, like the real proxy.
        const results = await sql.begin(async (tx) => {
          const out = [];
          for (const q of parsed.queries) {
            const bound = (q.params ?? []).map((p) =>
              p === null || p === undefined ? null : typeof p === "string" ? p : JSON.stringify(p),
            );
            const result = await tx.unsafe(q.query, bound).raw();
            out.push({
              rows: result.map((row) => row.map((v) => (v === null ? null : v.toString("utf8")))),
              fields: (result.columns ?? []).map((c) => ({
                name: c.name, tableID: c.table ?? 0, columnID: c.number ?? 0,
                dataTypeID: c.type, dataTypeSize: -1, dataTypeModifier: -1, format: "text",
              })),
              rowCount: result.count ?? result.length,
              command: result.command ?? "",
            });
          }
          return out;
        });
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ results }));
      } else {
        const result = await runOne(parsed);
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify(result));
      }
    } catch (err) {
      // Neon proxy error shape: HTTP 400 + {message, code, detail, ...};
      // the driver copies the pg fields onto the thrown error.
      res.writeHead(400, { "content-type": "application/json" });
      res.end(JSON.stringify({
        message: err.message,
        code: err.code,
        detail: err.detail,
        hint: err.hint,
        severity: err.severity,
        position: err.position,
        schema: err.schema_name,
        table: err.table_name,
        column: err.column_name,
        constraint: err.constraint_name,
      }));
    }
  });
});

server.listen(port, "127.0.0.1", () => {
  console.log(`neon-shim listening on 127.0.0.1:${port} -> ${connectionString.replace(/:[^:@/]+@/, ":***@")}`);
});
