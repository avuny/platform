import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Books-proven order: router plugin before react plugin, route-level
// code splitting on. Same-origin /api proxy keeps the refresh cookie
// first-party (frontend-standards §2); target is env-overridable for
// local erp/api development. CSP/cache headers land with the deploy
// surface, not the scaffold (named in AGENTS.md).
// One shared proxy for dev and preview: preview must mirror server
// or the persisted e2e tier (vite preview, #83) 404s on /api (B6).
const apiProxy = {
  "/api": {
    target: process.env.ERP_API_ORIGIN ?? "http://localhost:8787",
    changeOrigin: false,
    // Generated client base is /api; erp/api serves /auth/* at
    // its root, so strip the prefix (first live consumer, #83).
    rewrite: (path: string) => path.replace(/^\/api/, ""),
    // The api sets the refresh cookie with Path=/auth; the browser
    // only sends it to browser-facing /api/auth/* if the proxy
    // rewrites the Set-Cookie path to match (gate 8202614036).
    cookiePathRewrite: { "/auth": "/api/auth" },
  },
};

export default defineConfig({
  plugins: [
    tanstackRouter({ target: "react", autoCodeSplitting: true }),
    react(),
    tailwindcss(),
  ],
  server: { proxy: apiProxy },
  preview: { proxy: apiProxy },
});
