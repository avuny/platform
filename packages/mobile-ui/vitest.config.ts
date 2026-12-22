import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: [{ find: /^@avuny\/mobile-ui\/(.*)$/, replacement: new URL("./src/$1", import.meta.url).pathname }],
  },
  test: { environment: "node" },
});
