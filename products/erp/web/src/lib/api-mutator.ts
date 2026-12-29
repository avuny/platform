import { createFetchMutator } from "@avuny/api-client/mutator";
import { i18next } from "../i18n/index.js";
import { withRefreshLock } from "./refresh-lock.js";
import {
  getAccessToken,
  getSessionGeneration,
  setAccessToken,
} from "./session.js";

// Host wiring for the generated erp/api client (issue #50): the
// kit mutator owns envelope/error normalisation; this host injects
// the same-origin /api proxy base and the memory-only access
// token and the current host language, so the server fills `msg`
// per Accept-Language; screens still render host i18n keys mapped
// from the stable server code, never the server `msg`.
//
// Session refresh (#50): on a 401 the kit mutator calls
// `refreshSession` once (single-flight) and replays the request
// with the new token. Refresh is a direct fetch, not the generated
// client: the generated client imports this mutator, so routing
// refresh through it would cycle (the mutator also refuses to
// refresh credential endpoints, /auth/refresh included). Web
// refresh is the httpOnly cookie (never read here) plus the
// X-Requested-With CSRF header the api requires on the cookie
// path; the response carries only the new access token.
// Serialized across tabs via Web Locks (auth plan section 4.3):
// same-tab single-flight is the kit mutator; this lock stops two
// tabs presenting the same refresh cookie simultaneously.
const refreshSession = (): Promise<boolean> =>
  withRefreshLock(refreshSessionOnce);

const refreshSessionOnce = async (): Promise<boolean> => {
  const generation = getSessionGeneration();
  try {
    const response = await fetch("/api/auth/refresh", {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "content-type": "application/json",
        "x-requested-with": "XMLHttpRequest",
        "accept-language": i18next.language,
      },
      body: "{}",
    });
    if (!response.ok) return false;
    const body = (await response.json()) as { accessToken?: unknown };
    if (typeof body.accessToken !== "string" || !body.accessToken) {
      return false;
    }
    // Account switched while refresh was in flight: never install
    // the old session's token over the new identity.
    if (getSessionGeneration() !== generation) return false;
    setAccessToken(body.accessToken);
    return true;
  } catch {
    return false;
  }
};

export const customInstance = createFetchMutator({
  baseUrl: "/api",
  getAccessToken,
  getSessionGeneration,
  getLocale: () => i18next.language,
  refreshSession,
  requireSessionForWrites: true,
  // Refresh failed: the session is gone. Clear the memory token so
  // the route guard redirects to sign-in on next navigation; the
  // original 401 still surfaces to the caller as session-expired.
  onSessionExpired: () => setAccessToken(null),
});
