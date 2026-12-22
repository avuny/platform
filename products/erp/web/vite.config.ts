import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Books-proven order: router plugin before react plugin, route-level
// code splitting on. Same-origin /api proxy keeps the refresh cookie
// first-party (frontend-standards §2); target is env-overridable for
// local erp/api development. CSP/cache headers land with the deploy
// surface, not the scaffold (named in AGENTS.md).
//
// Named divergence from books (frontend-standards §3.10 improvement,
// books measures nothing): vendor chunks split by change cadence so
// no chunk trips the 500 kB warning and a host-only change does not
// invalidate the framework cache. Route chunks stay router-owned.
const vendorChunk = (id: string): string | undefined => {
  if (!id.includes("node_modules")) return undefined;
  if (/[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/.test(id)) {
    return "vendor-react";
  }
  if (id.includes("@tanstack")) return "vendor-tanstack";
  if (/i18next|intl-messageformat/.test(id)) return "vendor-i18n";
  // zod alone: @hono/zod-openapi stays in vendor, else the two
  // chunks import each other (circular chunk warning, measured).
  if (/[\\/]node_modules[\\/]zod[\\/]/.test(id)) {
    return "vendor-zod";
  }
  return "vendor";
};

export default defineConfig({
  plugins: [
    tanstackRouter({ target: "react", autoCodeSplitting: true }),
    react(),
    tailwindcss(),
  ],
  build: {
    rollupOptions: {
      output: { manualChunks: vendorChunk },
    },
  },
  server: {
    proxy: {
      "/api": {
        target: process.env.ERP_API_ORIGIN ?? "http://localhost:8787",
        changeOrigin: false,
      },
    },
  },
});
