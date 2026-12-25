import { defineConfig, devices } from "@playwright/test";
import { playwrightDefaults } from "@avuny/test-support";

// erp/web Playwright harness (issue #115), books-first from books
// apps/web/playwright.config.ts. The proven numbers (timeouts,
// retries, workers, trace/screenshot) come from the one shared home,
// @avuny/test-support playwrightDefaults (#84 slice 1, PR #121) —
// spread, never copied, so there is no duplicate harness.
//
// Named divergences from books, each with its reason:
// - No globalSetup/globalTeardown and no API/database webServer:
//   this slice is in-memory labelled. Specs intercept /api/** and
//   make no persisted-OTP, session, or version-bump claim; the real
//   rig (own user per test, capture-sink OTP) is #84 S2/S5.
// - No separate playwright.captures.config.ts (books shape): the
//   smoke spec writes EN/AR x dark/light captures into captures/
//   in the same run, so one config proves routes, axe, and capture
//   completeness together. Split only when a capture-only tier
//   needs different server state.
// - webServer serves the production build via vite preview (books
//   runs its dev servers): the shell has no API dependency in this
//   slice, and preview proves the built bundle users would load.
// - E2E is not wired into CI verify here: expensive-tier CI wiring
//   is #84 S4. Exact-head proof for this slice is the quoted local
//   Playwright/axe run plus captures; CI still runs
//   lint/typecheck/unit on the head.
const port = 4173;
const baseURL = process.env.ERP_WEB_E2E_URL ?? `http://localhost:${port}`;
const defaults = playwrightDefaults({ ci: Boolean(process.env.CI) });

export default defineConfig({
  ...defaults,
  testDir: "./e2e",
  reporter: process.env.CI
    ? [["github"], ["html", { open: "never" }]]
    : "list",
  use: {
    ...defaults.use,
    baseURL,
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: process.env.ERP_WEB_E2E_URL
    ? undefined
    : {
        command: `vite build && vite preview --port ${port} --strictPort`,
        url: baseURL,
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
      },
});
