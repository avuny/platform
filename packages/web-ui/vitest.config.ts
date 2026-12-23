import { defineConfig } from "vitest/config"

export default defineConfig({
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test-setup.ts"],
    globals: true,
  },
  resolve: {
    alias: [
      {
        find: /^@avuny\/web-ui\/(.*)$/,
        replacement: new URL("./src/$1", import.meta.url).pathname,
      },
    ],
  },
})
