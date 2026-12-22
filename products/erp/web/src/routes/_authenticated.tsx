import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { resolveGuard } from "../lib/guard.js";
import { hasSession } from "../lib/session.js";

// beforeLoad guard with return-to (frontend-standards §3.2); no
// session exists until the auth contracts merge, so protected
// routes honestly redirect to sign-in today.
export const Route = createFileRoute("/_authenticated")({
  beforeLoad: ({ location }) => {
    const decision = resolveGuard(hasSession(), location.pathname);
    if (!decision.allow) {
      throw redirect({
        to: decision.redirectTo,
        search: { returnTo: decision.returnTo },
      });
    }
  },
  component: () => <Outlet />,
});
