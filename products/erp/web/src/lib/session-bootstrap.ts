import type { SessionRefreshOutcome } from "@avuny/api-client/mutator";
import { refreshWebSession } from "./api-mutator.js";
import { getSessionGeneration, hasSession } from "./session.js";

// Session hydration (gate 8205178719 finding 3): the access
// token is memory-only, so a reload or deep link starts with no
// token even when the httpOnly refresh cookie is still valid.
// The protected-route parent (`_authenticated`) awaits this
// bootstrap before its guard decision: one cookie refresh
// installs the token, then the guard resolves against real
// session state instead of redirecting a signed-in user to
// sign-in. Identity itself is then read through the generated
// client (GET /auth/me in auth-api.ts), never invented here.
//
// Outcomes: "refreshed" hydrates; "expired" means no valid
// cookie (never signed in, or revoked) and the guard redirects;
// "transient" also redirects for this navigation but is not
// cached, so the next navigation retries once the API recovers.
// A confirmed-expired result is cached per session generation so
// repeated protected navigations do not hammer the refresh
// endpoint; an identity replacement in another tab changes the
// generation and re-arms hydration. Concurrent calls share one
// in-flight refresh.
export interface SessionBootstrapDeps {
  hasSession: () => boolean;
  /**
   * Refresh for the given expected generation: if the identity
   * is replaced while queued behind the cookie lock, the host
   * must not refresh or install the replacement token for this
   * attempt (gate 8210527481 finding 2); the retry below then
   * re-attempts explicitly for the new generation.
   */
  refresh: (
    expectedGeneration: number | string,
  ) => Promise<SessionRefreshOutcome>;
  getGeneration: () => number | string;
}

export const createSessionBootstrap = (deps: SessionBootstrapDeps) => {
  let inFlight: Promise<boolean> | null = null;
  let expiredGeneration: number | string | null = null;

  return async (): Promise<boolean> => {
    if (deps.hasSession()) return true;
    const generation = deps.getGeneration();
    if (expiredGeneration !== null && expiredGeneration === generation) {
      return false;
    }
    inFlight ??= (async () => {
      try {
        let outcome = await deps.refresh(generation);
        // Identity replaced in another tab mid-refresh: the first
        // attempt answered for the old epoch; retry once for the
        // new one instead of redirecting a signed-in user.
        if (
          outcome !== "refreshed" &&
          !deps.hasSession() &&
          deps.getGeneration() !== generation
        ) {
          outcome = await deps.refresh(deps.getGeneration());
          if (outcome === "expired") {
            expiredGeneration = deps.getGeneration();
          }
          return outcome === "refreshed" && deps.hasSession();
        }
        if (outcome === "refreshed") return deps.hasSession();
        if (outcome === "expired") expiredGeneration = generation;
        return false;
      } catch {
        // Refresh hosts report outcomes; a throw is transient.
        return false;
      } finally {
        inFlight = null;
      }
    })();
    return inFlight;
  };
};

export const ensureSessionHydrated = createSessionBootstrap({
  hasSession,
  refresh: refreshWebSession,
  getGeneration: getSessionGeneration,
});
