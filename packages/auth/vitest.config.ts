import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // The database cases in this package share one migrated database and
    // truncate the same tables in their own beforeEach: `race.test.ts` and
    // `drizzle/timing-oracle.test.ts` both do. Vitest runs test files in
    // parallel by default, so one file's truncate lands in the middle of
    // another's case. Postgres 52063856350 failed that way (a session seed
    // hit a foreign key violation because the identity had just been
    // truncated away) and Postgres 52064204174 failed the same way a second
    // time (the foreign session was gone by the time the case read it
    // back). Serial files remove the interleaving; a database per file
    // would be the other option and is more machinery than this package
    // needs.
    fileParallelism: false,
  },
});
