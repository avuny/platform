import { createFileRoute, redirect } from "@tanstack/react-router";
import { AuthenticatedLayout } from "../features/shell-module/authenticated-layout.js";
import { resolveGuard } from "../lib/guard.js";
import { hasSession } from "../lib/session.js";

// Thin route: beforeLoad guard with return-to (frontend-standards
// §3.2) plus the shell layout component; no translation in the
// route (surfaces/web/AGENTS.md). No session exists until the auth
// contracts merge, so protected routes honestly redirect to
// sign-in today.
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
  component: AuthenticatedLayout,
});
