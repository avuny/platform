import { defineConfig } from "vitest/config";

// Pure-logic colocated tests (books pattern): schema, i18n parity,
// theme/language resolution, session seam. No RN runtime needed.
export default defineConfig({
  test: { environment: "node", include: ["src/**/*.test.ts", "src/**/*.test.tsx"] },
});
