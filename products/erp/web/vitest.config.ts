import { defineConfig } from "vitest/config";

// Pure-logic colocated tests (books pattern): schema, i18n parity,
// theme/language resolution, guard return-to. No DOM needed yet.
export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "e2e/support/*.test.ts"],
  },
});
