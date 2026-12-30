// Cross-tab refresh serialization (issue #50, auth plan section
// 4.3): the kit mutator single-flights refresh within one tab,
// but two tabs can still present the same refresh cookie at the
// same time, and rotation/reuse rules can then revoke the
// session. The Web Locks API serializes across tabs of the same
// origin: the second tab waits, then refreshes with the cookie
// the first tab rotated to, never the retired one.
//
// Where Web Locks is unavailable (older browser, insecure
// context) a fallback still serializes instead of refusing
// sign-in outright (gate 8205178719 finding 6; coordinator
// proposed default): an in-memory queue serializes this tab, and
// a localStorage lease serializes across tabs. The lease carries
// an owner id and expiry, is renewed by heartbeat while held,
// and is verified after a settle delay so a competing tab that
// overwrote it wins and this tab waits. A crashed holder's lease
// expires and the next tab takes over. The fallback is
// best-effort where Web Locks is a platform guarantee: a tab
// frozen past its lease expiry (heartbeat stopped) can resume
// alongside the tab that took over, so the refresh fetch itself
// is timeout-bounded well inside the lease TTL (api-mutator.ts).
// Where localStorage is also unavailable only the in-memory
// queue remains: sign-in still works in that single context.
export interface RefreshLockManager {
  request<T>(name: string, callback: () => Promise<T>): Promise<T>;
}

export const REFRESH_LOCK_NAME = "avuny-session-refresh";
export const REFRESH_LOCK_LEASE_KEY = "avuny.session-refresh-lock";

export interface RefreshLockStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface FallbackLockDeps {
  /** Shared cross-tab storage; null/absent = in-memory only. */
  storage?: RefreshLockStorage | null;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  ownerId?: () => string;
  /** Lease lifetime; heartbeat renews at a third of this. */
  leaseTtlMs?: number;
  /** Delay after writing the lease before verifying ownership. */
  settleMs?: number;
  /** Poll interval while another tab holds the lease. */
  pollMs?: number;
  /** Bound on waiting for another tab before giving up. */
  waitMs?: number;
}

interface Lease {
  owner: string;
  expiresAt: number;
}

const readLease = (storage: RefreshLockStorage): Lease | null => {
  try {
    const raw = storage.getItem(REFRESH_LOCK_LEASE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Lease>;
    if (
      typeof parsed.owner !== "string" ||
      typeof parsed.expiresAt !== "number" ||
      !Number.isFinite(parsed.expiresAt)
    ) {
      return null;
    }
    return { owner: parsed.owner, expiresAt: parsed.expiresAt };
  } catch {
    return null;
  }
};

const defaultOwnerId = (): string =>
  globalThis.crypto?.randomUUID?.() ??
  `tab-${Math.random().toString(36).slice(2)}-${Date.now()}`;

/**
 * One fallback lock instance per tab/context. The in-memory queue
 * serializes callers in this context even when storage is
 * unavailable; the lease serializes across contexts sharing the
 * storage. Exported as a factory so tests can simulate two tabs
 * (two instances, one shared storage).
 */
export const createFallbackRefreshLock = (deps: FallbackLockDeps = {}) => {
  const now = deps.now ?? Date.now;
  const sleep =
    deps.sleep ??
    ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const leaseTtlMs = deps.leaseTtlMs ?? 20_000;
  const settleMs = deps.settleMs ?? 75;
  const pollMs = deps.pollMs ?? 100;
  const waitMs = deps.waitMs ?? 45_000;
  let tail: Promise<unknown> = Promise.resolve();

  const storage = (): RefreshLockStorage | null => {
    if (deps.storage !== undefined) return deps.storage;
    try {
      return globalThis.localStorage ?? null;
    } catch {
      return null;
    }
  };

  const acquireLease = async (
    store: RefreshLockStorage,
  ): Promise<() => void> => {
    const owner = (deps.ownerId ?? defaultOwnerId)();
    const deadline = now() + waitMs;
    for (;;) {
      const existing = readLease(store);
      if (!existing || existing.expiresAt <= now()) {
        try {
          store.setItem(
            REFRESH_LOCK_LEASE_KEY,
            JSON.stringify({ owner, expiresAt: now() + leaseTtlMs }),
          );
        } catch {
          // Storage turned unwritable mid-flight: fall back to
          // in-memory-only rather than refusing the session.
          return () => undefined;
        }
        // Settle, then verify: if a competing tab wrote after us
        // it owns the lease and we wait for it below.
        await sleep(settleMs);
        if (readLease(store)?.owner === owner) break;
      }
      if (now() >= deadline) {
        throw new Error("refresh lock wait timed out");
      }
      await sleep(pollMs);
    }
    // Heartbeat: a long callback (sign-in round-trip) must not
    // lose the lease to expiry while it is still the cookie
    // writer. Renewal only ever extends our own lease.
    const heartbeat = setInterval(() => {
      try {
        if (readLease(store)?.owner === owner) {
          store.setItem(
            REFRESH_LOCK_LEASE_KEY,
            JSON.stringify({ owner, expiresAt: now() + leaseTtlMs }),
          );
        }
      } catch {
        // Best-effort: the original expiry still bounds others.
      }
    }, Math.max(10, Math.floor(leaseTtlMs / 3)));
    return () => {
      clearInterval(heartbeat);
      try {
        if (readLease(store)?.owner === owner) {
          store.removeItem(REFRESH_LOCK_LEASE_KEY);
        }
      } catch {
        // Lease expiry is the backstop if removal fails.
      }
    };
  };

  return async <T>(run: () => Promise<T>): Promise<T> => {
    const queued = tail.then(async () => {
      const store = storage();
      const release = store ? await acquireLease(store) : () => undefined;
      try {
        return await run();
      } finally {
        release();
      }
    });
    tail = queued.catch(() => undefined);
    return queued;
  };
};

const fallbackLock = createFallbackRefreshLock();

export const withRefreshLock = async <T>(
  run: () => Promise<T>,
  locks: RefreshLockManager | undefined = globalThis.navigator?.locks,
): Promise<T> => {
  if (locks) return locks.request(REFRESH_LOCK_NAME, run);
  return fallbackLock(run);
};
