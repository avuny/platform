/**
 * Shared Playwright defaults, from books `apps/web/playwright.config.ts`
 * (books `a5915c8f`). Slice 1 ships the values as a plain object so a
 * product harness (#115 erp/web first) spreads them into its own
 * `defineConfig` — one home for the proven numbers, no duplicate
 * harness, and no `@playwright/test` dependency in this package
 * until a consumer proves it needs the types re-exported.
 *
 * Tier naming contract (#84): e2e specs are `*.e2e.ts`, never
 * `*.spec.ts`, so vitest never picks them up; integration specs are
 * `*.int.test.ts` against a real database; everything else is unit.
 */
export interface PlaywrightDefaults {
  testMatch: string
  fullyParallel: true
  forbidOnly: boolean
  timeout: number
  expect: { timeout: number }
  retries: number
  workers: number | undefined
  use: {
    locale: string
    actionTimeout: number
    navigationTimeout: number
    trace: "retain-on-failure"
    screenshot: "only-on-failure"
  }
}

export function playwrightDefaults(options: { ci: boolean }): PlaywrightDefaults {
  const { ci } = options
  return {
    // Not *.spec.ts: the web unit runner would pick those up.
    testMatch: "**/*.e2e.ts",
    // Every test registers its own user, so tests never share rows.
    fullyParallel: true,
    forbidOnly: ci,
    // Heavy journeys run the real API and database through the UI
    // and pass Playwright's 30s default under load (books measure).
    timeout: 90_000,
    // Assertions wait 15s instead of the 5s default: the 5s was the
    // real cause of specs failing first attempt and passing on
    // retry, hiding the signal (books #897).
    expect: { timeout: 15_000 },
    retries: ci ? 1 : 0,
    // Two workers per CI job; sharding is the scaling lever, not
    // more workers hammering the same API (books #700).
    workers: ci ? 2 : undefined,
    use: {
      // Specs read English copy from the contracts locale files.
      locale: "en-US",
      // Named action/navigation timeouts: Playwright defaults to
      // none, so a locator that never resolves burns the whole
      // test budget and reports only "timeout exceeded" (books #1813).
      actionTimeout: 30_000,
      navigationTimeout: 45_000,
      trace: "retain-on-failure",
      screenshot: "only-on-failure",
    },
  }
}
