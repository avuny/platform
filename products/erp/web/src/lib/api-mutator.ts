import {
  createFetchMutator,
  type SessionRefreshOutcome,
} from "@avuny/api-client/mutator";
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
// Session refresh (#50): on a canonical expired-session 401 the
// kit mutator calls `refreshWebSession` once (single-flight) and
// replays the request with the new token. Refresh is a direct
// fetch, not the generated client: the generated client imports
// this mutator, so routing refresh through it would cycle (the
// mutator also refuses to refresh credential endpoints,
// /auth/refresh included). Web refresh is the httpOnly cookie
// (never read here) plus the X-Requested-With CSRF header the api
// requires on the cookie path; the response carries only the new
// access token. Serialized across tabs (auth plan section 4.3):
// same-tab single-flight is the kit mutator; the refresh lock
// stops two tabs presenting the same refresh cookie
// simultaneously (Web Locks, with a lease fallback).
//
// Outcome classification (gate 8205178719 findings 1+7): only a
// canonical refresh 401 confirms the credential is invalid and
// expires the session. Every other outcome — 403, 5xx, network
// failure, malformed success body, lock wait, and the bounded
// fetch timeout below — is transient: the local session is
// preserved and the caller surfaces a retryable error instead of
// a forced sign-out. The timeout also bounds how long the
// cross-tab lock can be held by a stalled refresh.
export const REFRESH_TIMEOUT_MS = 10_000;

export const refreshWebSession = (): Promise<SessionRefreshOutcome> =>
  withRefreshLock(refreshSessionOnce).catch(
    // Lock wait timeout / storage failure: infrastructure, not
    // proof the credential is invalid.
    (): SessionRefreshOutcome => "transient",
  );

const refreshSessionOnce = async (): Promise<SessionRefreshOutcome> => {
  const generation = getSessionGeneration();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REFRESH_TIMEOUT_MS);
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
      signal: controller.signal,
    });
    if (response.status === 401) return "expired";
    if (!response.ok) return "transient";
    const body = (await response.json()) as { accessToken?: unknown };
    if (typeof body.accessToken !== "string" || !body.accessToken) {
      return "transient";
    }
    // Account switched while refresh was in flight: never install
    // the old session's token over the new identity. Reported as
    // expired for the stale request only; the mutator's
    // generation guard keeps the new session untouched.
    if (getSessionGeneration() !== generation) return "expired";
    setAccessToken(body.accessToken);
    return "refreshed";
  } catch {
    // Network failure, timeout abort, malformed JSON: transient.
    return "transient";
  } finally {
    clearTimeout(timer);
  }
};

export const customInstance = createFetchMutator({
  baseUrl: "/api",
  getAccessToken,
  getSessionGeneration,
  getLocale: () => i18next.language,
  refreshSession: refreshWebSession,
  requireSessionForWrites: true,
  // Confirmed-expired refresh only (never transient): clear the
  // memory token so the route guard redirects to sign-in on next
  // navigation; the original 401 still surfaces to the caller.
  onSessionExpired: () => setAccessToken(null),
});
