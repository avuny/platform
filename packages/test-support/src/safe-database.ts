/**
 * Safe test-database guard, ported from books
 * `apps/server/src/api/test-support/env.ts` (books `a5915c8f`), the
 * highest-value copy in the #84 standard draft: it lands before any
 * rig exists, so no future reset/seed helper can be written without
 * passing it.
 *
 * Named divergence from books: the Neon HTTP proxy hosts
 * (`db.localtest.me`, `*.localtest.me`) are not inherited. They exist
 * in books only because its production driver is sessionless HTTP;
 * platform has no runtime DB client yet, and inheriting the proxy
 * shape now would bake in a constraint nobody chose (#84 draft,
 * coordinator delta 119 slice 1). If a sessionless driver is chosen,
 * the proxy question reopens explicitly in that decision record.
 */

const LOCAL_HOSTS = new Set([
  "localhost",
  "127.0.0.1",
  "::1",
  "[::1]",
  "postgres", // docker-compose service name
])

function parseTestDatabaseUrl(connectionString: string): URL {
  try {
    return new URL(connectionString)
  } catch {
    throw new Error("TEST_DATABASE_URL is not a valid URL")
  }
}

function databaseName(url: URL): string {
  return decodeURIComponent(url.pathname.replace(/^\//, ""))
}

/**
 * The integration suite drops and recreates schemas, so it must never
 * run against anything that is not obviously a dedicated test
 * database: the name must carry a `test`/`e2e` segment, and the host
 * must be local unless the operator explicitly opts in with
 * `TEST_DB_ALLOW_REMOTE=1` (books: a dedicated remote test branch).
 */
export function assertSafeTestDatabase(
  connectionString: string,
  env: Record<string, string | undefined> = process.env,
): void {
  const url = parseTestDatabaseUrl(connectionString)
  const dbName = databaseName(url)
  if (!/(^|[_-])(test|e2e)($|[_-])/i.test(dbName)) {
    throw new Error(
      `Refusing to reset database "${dbName}": the name must contain "test" or "e2e" (for example avuny_test).`,
    )
  }
  if (!LOCAL_HOSTS.has(url.hostname) && env.TEST_DB_ALLOW_REMOTE !== "1") {
    throw new Error(
      `TEST_DATABASE_URL points at remote host "${url.hostname}". Set TEST_DB_ALLOW_REMOTE=1 only for a dedicated test database.`,
    )
  }
}

/**
 * The strict form of the host check: a local database and nothing
 * else, with no environment variable that can widen it (books
 * #1736). A writer whose whole safety claim is "this never touches
 * anything live" must not inherit the remote escape hatch, or the
 * claim is only as strong as the environment it happens to run in.
 */
export function assertLocalTestDatabase(connectionString: string): void {
  const url = parseTestDatabaseUrl(connectionString)
  if (LOCAL_HOSTS.has(url.hostname)) return
  throw new Error(
    `Refusing to write test fixtures: TEST_DATABASE_URL points at "${url.hostname}", which is not a local test database. TEST_DB_ALLOW_REMOTE does not apply to this writer.`,
  )
}

/**
 * Re-check the server-reported database before any schema drop
 * (#84 draft rule 1): the URL can lie (proxy, search_path, a
 * connection pooler routing elsewhere); `current_database()` cannot.
 * Callers pass the value their driver reports; this stays driver-free
 * until the S2 rig picks one.
 */
export function assertServerReportedTestDatabase(reportedName: string): void {
  if (!/(^|[_-])(test|e2e)($|[_-])/i.test(reportedName)) {
    throw new Error(
      `Refusing to reset database "${reportedName}": the server-reported name must contain "test" or "e2e". The connection string and the server disagree, or this is not a test database.`,
    )
  }
}
