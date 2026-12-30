import {
  createFetchMutator,
  type SessionRefreshOutcome,
} from "@avuny/api-client/mutator";
import { i18next } from "../i18n/index.js";
import { withRefreshLock } from "./refresh-lock.js";
import {
  getAccessToken,
  getSessionGeneration,
  getSessionSnapshot,
  installRefreshedToken,
  isIdentityReplacementPending,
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
// simultaneously (Web Locks, fail-closed without it:
// refresh-lock.ts).
//
// Outcome classification (gate 8205178719 findings 1+7; gate
// 8210527481 finding 1): a canonical refresh 401 confirms the
// credential is invalid and expires the session, and so does a
// refresh 403 whose structured error code is ACCOUNT_SUSPENDED
// — the auth service revokes the session before answering that
// code (packages/auth service + errors map), so preserving the
// local token would strand a revoked session as signed-in. The
// Origin/CSRF security 403 carries INVALID_CREDENTIALS instead
// and stays transient, as does every other outcome — other
// non-401 statuses, 5xx, network failure, malformed success
// body, lock wait, and the bounded fetch timeout below: the
// local session is preserved and the caller surfaces a
// retryable error instead of a forced sign-out. Classification
// reads the structured `error` code only, never message text.
// The fetch timeout also bounds how long the cross-tab lock can
// be held by a stalled refresh, and lock acquisition itself is
// wait-bounded (finding 6): a stalled holder in another tab
// cannot queue this refresh unbounded, and a wait timeout is
// transient, never expiry.
export const REFRESH_TIMEOUT_MS = 10_000;
export const REFRESH_LOCK_WAIT_TIMEOUT_MS = 15_000;

/**
 * Refresh the session generation the caller started in. The
 * expected generation is captured before queueing for the
 * cross-tab cookie lock and re-checked after acquisition
 * (gate 8210527481 finding 2): a request queued behind another
 * tab's sign-in must not refresh — or install — the replacement
 * identity's token when it finally acquires the lock.
 */
export const refreshWebSession = (
  expectedGeneration: number | string = getSessionGeneration(),
): Promise<SessionRefreshOutcome> =>
  withRefreshLock(
    () => refreshSessionOnce(expectedGeneration),
    undefined,
    { waitTimeoutMs: REFRESH_LOCK_WAIT_TIMEOUT_MS },
  ).catch(
    // Lock unavailable / wait timeout: infrastructure, not
    // proof the credential is invalid; the refresh request
    // never ran.
    (): SessionRefreshOutcome => "transient",
  );

const refreshSessionOnce = async (
  expectedGeneration: number | string,
): Promise<SessionRefreshOutcome> => {
  // Identity replaced while queued behind the cookie lock (or
  // before this attempt started): never present the replacement
  // identity's cookie for the stale request, and install
  // nothing. "expired" is for the stale request only; the
  // mutator's generation guard leaves the new session intact.
  if (getSessionGeneration() !== expectedGeneration) return "expired";
  // Identity replacement pending in another tab (advisory gate
  // 8219500989 finding 1): never present the possibly-replaced
  // cookie, even for a request captured before the marker.
  // "expired" is for the stale request only.
  if (isIdentityReplacementPending()) return "expired";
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
    if (response.status === 403) {
      // Structured code decides: ACCOUNT_SUSPENDED means the
      // server already revoked this session (expired); the
      // Origin/CSRF security refusal and any other 403 code are
      // transient. An unreadable body proves nothing: transient.
      const body: unknown = await response.json().catch(() => null);
      const code =
        body && typeof body === "object"
          ? ((body as Record<string, unknown>).error ??
            (body as Record<string, unknown>).code)
          : undefined;
      return code === "ACCOUNT_SUSPENDED" ? "expired" : "transient";
    }
    if (!response.ok) return "transient";
    const body = (await response.json()) as { accessToken?: unknown };
    if (typeof body.accessToken !== "string" || !body.accessToken) {
      return "transient";
    }
    // Account switched while refresh was in flight: never install
    // the old session's token over the new identity. Reported as
    // expired for the stale request only; the mutator's
    // generation guard keeps the new session untouched.
    // Checked and bound atomically: a generation read followed
    // by a separate install could tag this token with a
    // replacement generation (gate 8218407463 finding 1).
    if (!installRefreshedToken(body.accessToken, expectedGeneration)) {
      return "expired";
    }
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
  getSessionSnapshot,
  getLocale: () => i18next.language,
  refreshSession: refreshWebSession,
  requireSessionForWrites: true,
  // Confirmed-expired refresh only (never transient): clear the
  // memory token so the route guard redirects to sign-in on next
  // navigation; the original 401 still surfaces to the caller.
  onSessionExpired: () => setAccessToken(null),
});
