// Cross-tab cookie-writer serialization (issue #50, auth plan
// section 4.3): the kit mutator single-flights refresh within
// one tab, but two tabs can still present the same refresh
// cookie at the same time, and rotation/reuse rules can then
// revoke the session. The Web Locks API serializes across tabs
// of the same origin: the second tab waits, then refreshes
// with the cookie the first tab rotated to, never the retired
// one. Sign-in and sign-up take the same lock: they write the
// same cookie, and a delayed refresh response must not
// overwrite a newer sign-in cookie.
//
// Web Locks is a hard requirement for every cookie-writing
// operation — the modern-browser floor approved in owner
// decision 6 (board relay 8246932333, 31 Dec 2026), not an
// interim default: where navigator.locks is unavailable
// (unsupported browser, insecure context) acquisition fails
// closed — it throws and the callback never runs, the caller
// surfaces a clear retryable error, and the acquisition wait
// is bounded. Unsupported browsers are not claimed as
// supported; there is no unsafe fallback. There is deliberately
// no storage-lease/bakery fallback: localStorage offers no
// atomic cross-context mutex, so a fallback cannot prove
// exclusive ownership of the cookie write. Callers classify
// the refusal as a retryable host error, never as session
// expiry: nothing reached the server.
export interface RefreshLockManager {
  request<T>(name: string, callback: () => Promise<T>): Promise<T>;
  request<T>(
    name: string,
    options: { signal: AbortSignal },
    callback: () => Promise<T>,
  ): Promise<T>;
}

export const REFRESH_LOCK_NAME = "avuny-session-refresh";

/**
 * Lock acquisition failure before the callback ran: either Web
 * Locks is unavailable (`unavailable`) or the bounded
 * acquisition wait expired (`wait-timeout`). In both cases the
 * cookie-writing callback never ran and nothing reached the
 * server, so callers must map this to a retryable error and
 * must not expire the local session.
 */
export class RefreshLockError extends Error {
  readonly reason: "unavailable" | "wait-timeout";

  constructor(reason: "unavailable" | "wait-timeout") {
    super(
      reason === "unavailable"
        ? "refresh lock unavailable: Web Locks required"
        : "refresh lock wait timed out",
    );
    this.name = "RefreshLockError";
    this.reason = reason;
  }
}

export interface RefreshLockOptions {
  /**
   * Bound on lock-acquisition wait: a stalled holder must not
   * queue a cookie writer unbounded. Expiry of the bound
   * rejects acquisition with `RefreshLockError`
   * (`wait-timeout`); the callback never runs.
   */
  waitTimeoutMs?: number;
}

export const withRefreshLock = async <T>(
  run: () => Promise<T>,
  locks: RefreshLockManager | undefined = globalThis.navigator?.locks,
  options: RefreshLockOptions = {},
): Promise<T> => {
  if (!locks) {
    // Fail closed: without Web Locks there is no verified
    // cross-tab exclusion, so the cookie-writing callback must
    // not run unserialized.
    throw new RefreshLockError("unavailable");
  }
  if (options.waitTimeoutMs === undefined) {
    return locks.request(REFRESH_LOCK_NAME, run);
  }
  // Abortable acquisition wait: aborting while queued rejects
  // without running the callback; aborting after the lock is
  // granted does not interrupt the callback itself.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.waitTimeoutMs);
  let granted = false;
  try {
    return await locks.request(
      REFRESH_LOCK_NAME,
      { signal: controller.signal },
      async () => {
        granted = true;
        return run();
      },
    );
  } catch (error) {
    // An abort rejection before the callback was granted the
    // lock is the acquisition bound expiring, not a callback
    // failure: surface it as the typed retryable lock error.
    if (
      !granted &&
      error instanceof Error &&
      error.name === "AbortError"
    ) {
      throw new RefreshLockError("wait-timeout");
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
};
