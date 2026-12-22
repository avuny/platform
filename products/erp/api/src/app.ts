import { createAuthService, type AuthDeps } from "@avuny/auth";
import { createAuthRoutes, requireAuthFromHeader } from "@avuny/auth/hono";
import { Hono } from "hono";

// Composition root wiring (books apps/server cleaned: app factory
// separate from the server entry, modules mounted explicitly).
export function createErpApiApp(authDeps: AuthDeps) {
  const auth = createAuthService(authDeps);
  const app = new Hono();
  app.route("/", createAuthRoutes(auth));
  app.get("/auth/me", async (c) => {
    const result = await requireAuthFromHeader(auth, c.req.header("authorization"));
    if (!result.ok) return c.json({ error: result.error, msg: result.msg }, 401);
    return c.json(result.data);
  });
  app.get("/health", (c) => c.json({ ok: true }));
  return { app, auth };
}
