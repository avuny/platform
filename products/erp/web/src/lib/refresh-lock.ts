// Cross-tab refresh serialization (issue #50, auth plan section
// 4.3): the kit mutator single-flights refresh within one tab,
// but two tabs can still present the same refresh cookie at the
// same time, and rotation/reuse rules can then revoke the
// session. The Web Locks API serializes across tabs of the same
// origin: the second tab waits, then refreshes with the cookie
// the first tab rotated to, never the retired one. Where Web
// Locks is unavailable refresh AND sign-in/sign-up fail closed
// (supported floor: secure-context browsers with Web Locks +
// localStorage; older environments cannot establish a session): presenting the
// cookie unserialized is exactly the reuse-revocation path, so
// the host treats it as a failed refresh and routes to sign-in
// instead of risking the session (advisory gate 8201842576).
export interface RefreshLockManager {
  request<T>(name: string, callback: () => Promise<T>): Promise<T>;
}

export const REFRESH_LOCK_NAME = "avuny-session-refresh";

export const withRefreshLock = async <T>(
  run: () => Promise<T>,
  locks: RefreshLockManager | undefined = globalThis.navigator?.locks,
): Promise<T> => {
  if (!locks) {
    throw new Error("Web Locks unavailable: refresh not attempted");
  }
  return locks.request(REFRESH_LOCK_NAME, run);
};
