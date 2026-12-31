import { defineConfig } from "vitest/config"

export default defineConfig({
  test: {
    // The integration suites in this package share one database and
    // truncate the same tables in their own beforeEach:
    // postgres-job-queue.integration.test.ts truncates jobs_jobs,
    // postgres-outbox.integration.test.ts truncates
    // jobs_outbox_events (+ fixtures), and
    // dispatcher.integration.test.ts truncates both. Vitest runs
    // test files in parallel by default, so one file's truncate
    // lands in the middle of another's case and its rows vanish
    // mid-loop. Dev Postgres run 52103243466 failed that way twice
    // at 6f3e1fb6, at a different assertion each attempt
    // (postgres-outbox.integration.test.ts:257/:324, then :335 —
    // claimed/dead counters reading 0 because the row was
    // truncated away, not because the relay misbehaved). Serial
    // files remove the interleaving, the same cure
    // packages/auth/vitest.config.ts already carries for the same
    // shape; a database per file would be more machinery than this
    // package needs.
    fileParallelism: false,
  },
})
