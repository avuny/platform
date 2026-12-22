import { createAuthService, type AuthDeps } from "@avuny/auth";
import { authErrorMessageKey } from "@avuny/auth/contracts";
import { createAuthRoutes, requireAuthFromHeader } from "@avuny/auth/hono";
import { Hono } from "hono";
import { translateAuthError } from "./intl/auth-messages.js";

// Composition root wiring (books apps/server cleaned: app factory
// separate from the server entry, modules mounted explicitly).
// Auth errors carry code + stable message key; this api's intl
// layer owns en/ar catalogues and fills `msg` per request locale.
export function createErpApiApp(authDeps: AuthDeps) {
  const auth = createAuthService(authDeps);
  const app = new Hono();
  app.route(
    "/",
    createAuthRoutes(auth, { translateError: translateAuthError }),
  );
  app.get("/auth/me", async (c) => {
    const result = await requireAuthFromHeader(auth, c.req.header("authorization"));
    if (!result.ok) {
      return c.json(
        {
          error: result.error,
          messageKey: authErrorMessageKey[result.error],
          msg: translateAuthError(
            result.error,
            c.req.header("accept-language") ?? null,
          ),
        },
        401,
      );
    }
    return c.json(result.data);
  });
  app.get("/health", (c) => c.json({ ok: true }));
  return { app, auth };
}
