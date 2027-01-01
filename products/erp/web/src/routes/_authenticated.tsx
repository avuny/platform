import { createFileRoute, redirect } from "@tanstack/react-router";
import { AuthenticatedLayout } from "../adapters/authenticated-layout.js";
import { resolveGuard } from "../lib/guard.js";
import { ensureSessionHydrated } from "../lib/session-bootstrap.js";
import { hasSession } from "../lib/session.js";

// Parent bootstrap + beforeLoad guard with return-to
// (frontend-standards §3.2): the access token is memory-only, so
// on reload/deep link this parent first hydrates the session
// from the httpOnly refresh cookie (one serialized refresh,
// session-bootstrap.ts) and only then resolves the guard — a
// valid cookie restores the protected session instead of
// redirecting to sign-in (gate 8205178719 finding 3). No valid
// cookie (or a transient refresh failure) still redirects with
// return-to; transient failures retry on the next navigation.
export const Route = createFileRoute("/_authenticated")({
  beforeLoad: async ({ location }) => {
    await ensureSessionHydrated();
    const decision = resolveGuard(hasSession(), location.pathname);
    if (!decision.allow) {
      throw redirect({
        to: decision.redirectTo,
        search: { returnTo: decision.returnTo },
      });
    }
  },
  component: AuthenticatedLayout,
});
