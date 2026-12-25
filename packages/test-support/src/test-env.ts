import { assertSafeTestDatabase } from "./safe-database.js"

/**
 * Test environment defaults (#84 draft rule 4): the unit project
 * points at nothing. The full env shape is present so config parsing
 * succeeds, but the database URL resolves nowhere, so a unit spec
 * that quietly queries fails instead of passing against a real
 * database it was never meant to touch.
 *
 * Named divergence from books `loadTestEnv`: no dotenv file loading
 * in slice 1. Books reads `.env.test` over a committed
 * `.env.test.example`; platform has no product server env contract
 * yet, so this module ships the pure defaults + guard and leaves
 * file loading to the first consumer that proves the shape (S2).
 * Precedence rule carried over: shell/CI > test file > committed
 * defaults, and a real `.env` is never read by a test process.
 */

/** Resolves nowhere by design (`.invalid` never resolves, RFC 2606). */
export const UNIT_DATABASE_URL =
  "postgres://test:test@db.unit-test.invalid:5432/avuny_test"

export function unitTestEnv(
  overrides: Record<string, string> = {},
): Record<string, string> {
  return {
    NODE_ENV: "test",
    DATABASE_URL: UNIT_DATABASE_URL,
    TEST_DATABASE_URL: UNIT_DATABASE_URL,
    // OTPs/invitations are captured, never sent (books rule).
    MESSAGE_SENDER_MODE: "capture",
    BACKGROUND_RUNNER: "inline",
    ...overrides,
  }
}

/**
 * Fill missing variables from committed defaults without overriding
 * anything already set — the precedence half of books' dotenv
 * layering, kept pure so it is unit-testable without files.
 */
export function applyEnvDefaults(
  env: Record<string, string | undefined>,
  defaults: Record<string, string>,
): Record<string, string | undefined> {
  for (const [key, value] of Object.entries(defaults)) {
    env[key] ??= value
  }
  return env
}

/**
 * The integration/e2e entry check: a test database URL must exist
 * and pass the safe-database guard before anything imports app
 * config. Returns the URL so callers wire it explicitly.
 */
export function requireTestDatabaseUrl(
  env: Record<string, string | undefined> = process.env,
): string {
  const url = env.TEST_DATABASE_URL
  if (!url) {
    throw new Error(
      "TEST_DATABASE_URL is not set. Integration and e2e tiers need a dedicated test database; unit tests must use unitTestEnv() instead.",
    )
  }
  assertSafeTestDatabase(url, env)
  return url
}
