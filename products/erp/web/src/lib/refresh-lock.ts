// Cross-tab refresh serialization (issue #50, auth plan section
// 4.3): the kit mutator single-flights refresh within one tab,
// but two tabs can still present the same refresh cookie at the
// same time, and rotation/reuse rules can then revoke the
// session. The Web Locks API serializes across tabs of the same
// origin: the second tab waits, then refreshes with the cookie
// the first tab rotated to, never the retired one.
//
// Where Web Locks is unavailable (older browser, insecure
// context) the fallback is a Lamport bakery queue over
// per-owner localStorage intent keys (gate 8210527481 finding
// 3): each contender writes only its own intent key, takes a
// ticket above every ticket it can see, and waits while any
// unexpired contender is still choosing or holds a smaller
// (ticket, owner) pair. Unlike the previous single shared
// lease, a stale contender that read an empty store long ago
// cannot overwrite the holder's claim: it publishes its own
// intent, sees the holder's smaller ticket, and waits. The
// fallback fails closed: without shared storage, or when an
// intent write/read-back cannot be verified, the cookie-writing
// callback never runs and acquisition throws instead of
// proceeding unserialized. Intents carry an expiry renewed by
// heartbeat so a crashed tab's claim is eventually ignored.
//
// Named limit (not proven atomic): bakery exclusion assumes
// each localStorage operation is atomic and visible to other
// tabs in order, which the Web Storage spec does not guarantee
// as a cross-context mutex, and a tab frozen past its intent
// expiry can resume inside its callback after another tab has
// taken over. Web Locks has neither gap; whether it becomes a
// hard browser floor is an owner item via the coordinator.
// The refresh fetch itself is timeout-bounded well inside the
// intent TTL (api-mutator.ts).
export interface RefreshLockManager {
  request<T>(name: string, callback: () => Promise<T>): Promise<T>;
  request<T>(
    name: string,
    options: { signal: AbortSignal },
    callback: () => Promise<T>,
  ): Promise<T>;
}

export const REFRESH_LOCK_NAME = "avuny-session-refresh";
export const REFRESH_LOCK_LEASE_KEY = "avuny.session-refresh-lock";
const INTENT_KEY_PREFIX = `${REFRESH_LOCK_LEASE_KEY}.intent.`;

export interface RefreshLockStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  readonly length: number;
  key(index: number): string | null;
}

export interface FallbackLockDeps {
  /** Shared cross-tab storage; null/absent = fail closed. */
  storage?: RefreshLockStorage | null;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  ownerId?: () => string;
  /** Intent lifetime; heartbeat renews at a third of this. */
  leaseTtlMs?: number;
  /** Poll interval while another tab holds the lock. */
  pollMs?: number;
  /** Bound on waiting for another tab before giving up. */
  waitMs?: number;
}

export interface RefreshLockOptions {
  /**
   * Bound on lock-acquisition wait (gate 8210527481 finding 6):
   * a stalled holder must not queue a refresh unbounded.
   * Expiry of the bound rejects acquisition; the callback never
   * runs. Callers classify that as transient, never expiry.
   */
  waitTimeoutMs?: number;
}

interface Intent {
  owner: string;
  /** Null while the contender is still choosing its ticket. */
  ticket: number | null;
  expiresAt: number;
}

const defaultOwnerId = (): string =>
  globalThis.crypto?.randomUUID?.() ??
  `tab-${Math.random().toString(36).slice(2)}-${Date.now()}`;

const parseIntent = (raw: string): Intent | null => {
  try {
    const parsed = JSON.parse(raw) as Partial<Intent>;
    if (
      typeof parsed.owner !== "string" ||
      !parsed.owner ||
      (parsed.ticket !== null &&
        (typeof parsed.ticket !== "number" ||
          !Number.isSafeInteger(parsed.ticket) ||
          parsed.ticket < 1)) ||
      typeof parsed.expiresAt !== "number" ||
      !Number.isFinite(parsed.expiresAt)
    ) {
      return null;
    }
    return {
      owner: parsed.owner,
      ticket: parsed.ticket ?? null,
      expiresAt: parsed.expiresAt,
    };
  } catch {
    return null;
  }
};

/**
 * One fallback lock instance per tab/context. The in-memory queue
 * serializes callers in this context; the bakery intents
 * serialize across contexts sharing the storage. Exported as a
 * factory so tests can simulate two tabs (two instances, one
 * shared storage).
 */
export const createFallbackRefreshLock = (deps: FallbackLockDeps = {}) => {
  const now = deps.now ?? Date.now;
  const sleep =
    deps.sleep ??
    ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const leaseTtlMs = deps.leaseTtlMs ?? 20_000;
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

  // Every intent currently in shared storage. A read failure
  // throws (fail closed): ownership that cannot be inspected
  // cannot be verified. An unparseable intent under our prefix
  // is reported as a choosing contender with no expiry, so it
  // blocks until the wait bound rather than being ignored.
  const readIntents = (store: RefreshLockStorage): Intent[] => {
    const intents: Intent[] = [];
    for (let index = 0; index < store.length; index += 1) {
      const key = store.key(index);
      if (!key?.startsWith(INTENT_KEY_PREFIX)) continue;
      const raw = store.getItem(key);
      if (raw === null) continue;
      intents.push(
        parseIntent(raw) ?? {
          owner: key.slice(INTENT_KEY_PREFIX.length),
          ticket: null,
          expiresAt: Number.POSITIVE_INFINITY,
        },
      );
    }
    return intents;
  };

  const acquire = async (
    store: RefreshLockStorage,
    deadline: number,
  ): Promise<() => void> => {
    const owner = (deps.ownerId ?? defaultOwnerId)();
    const intentKey = `${INTENT_KEY_PREFIX}${owner}`;
    let ticket: number | null = null;
    const writeIntent = (): void => {
      store.setItem(
        intentKey,
        JSON.stringify({ owner, ticket, expiresAt: now() + leaseTtlMs }),
      );
      // Read back: a write that silently did not publish leaves
      // this tab invisible to contenders, so ownership would be
      // unverified. Fail closed instead of proceeding.
      const published = store.getItem(intentKey);
      const parsed = published === null ? null : parseIntent(published);
      if (!parsed || parsed.owner !== owner || parsed.ticket !== ticket) {
        throw new Error("refresh lock intent could not be verified");
      }
    };
    const removeIntent = (): void => {
      try {
        store.removeItem(intentKey);
      } catch {
        // Intent expiry is the backstop if removal fails.
      }
    };
    // Heartbeat from the moment the intent is published: a long
    // wait or callback must not lose the claim to expiry while
    // it is still queued or is the cookie writer. Renewal only
    // ever rewrites our own intent key.
    let heartbeat: ReturnType<typeof setInterval> | undefined;
    try {
      // Choosing phase: publish intent before reading tickets,
      // so a contender scanning concurrently waits for our
      // ticket instead of entering ahead of it.
      writeIntent();
      heartbeat = setInterval(() => {
        try {
          writeIntent();
        } catch {
          // Best-effort: the published expiry still bounds
          // others, and the wait loop re-verifies ownership.
        }
      }, Math.max(10, Math.floor(leaseTtlMs / 3)));
      const seen = readIntents(store).filter(
        (intent) => intent.owner !== owner && intent.expiresAt > now(),
      );
      const highest = seen.reduce(
        (max, intent) => Math.max(max, intent.ticket ?? 0),
        0,
      );
      if (highest >= Number.MAX_SAFE_INTEGER) {
        throw new Error("refresh lock ticket space exhausted");
      }
      ticket = highest + 1;
      writeIntent();
      for (;;) {
        const contenders = readIntents(store).filter(
          (intent) => intent.owner !== owner && intent.expiresAt > now(),
        );
        const blocked = contenders.some(
          (intent) =>
            intent.ticket === null ||
            intent.ticket < ticket! ||
            (intent.ticket === ticket && intent.owner < owner),
        );
        if (!blocked) break;
        if (now() >= deadline) {
          throw new Error("refresh lock wait timed out");
        }
        await sleep(Math.min(pollMs, Math.max(1, deadline - now())));
      }
      // Final verification immediately before the callback: our
      // intent must still be published exactly as written.
      const own = store.getItem(intentKey);
      const parsedOwn = own === null ? null : parseIntent(own);
      if (!parsedOwn || parsedOwn.owner !== owner || parsedOwn.ticket !== ticket) {
        throw new Error("refresh lock ownership could not be verified");
      }
    } catch (error) {
      if (heartbeat !== undefined) clearInterval(heartbeat);
      removeIntent();
      throw error;
    }
    return () => {
      if (heartbeat !== undefined) clearInterval(heartbeat);
      removeIntent();
    };
  };

  return async <T>(
    run: () => Promise<T>,
    options: RefreshLockOptions = {},
  ): Promise<T> => {
    const deadline =
      now() + Math.min(waitMs, options.waitTimeoutMs ?? waitMs);
    let abandoned = false;
    let acquired = false;
    const queued = tail.then(async () => {
      if (abandoned || now() >= deadline) {
        throw new Error("refresh lock wait timed out");
      }
      const store = storage();
      if (!store) {
        // Fail closed: without shared storage there is no
        // verified cross-tab ownership, so the cookie-writing
        // callback must not run (gate 8210527481 finding 3).
        throw new Error("refresh lock storage unavailable");
      }
      const release = await acquire(store, deadline);
      if (abandoned) {
        // Wait bound expired while acquiring and the caller has
        // already been released as transient: the callback must
        // not run late behind its back.
        release();
        throw new Error("refresh lock wait timed out");
      }
      acquired = true;
      try {
        return await run();
      } finally {
        release();
      }
    });
    tail = queued.catch(() => undefined);
    if (options.waitTimeoutMs === undefined) return queued;
    // Bound the whole acquisition wait, including time queued
    // behind this context's in-memory tail: on timeout the
    // caller is released and the queued attempt is abandoned
    // before it can run the callback.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        // Acquisition bound only: once the callback holds the
        // lock, its own bounds (e.g. the refresh fetch timeout)
        // govern, and the caller keeps waiting for its result.
        if (acquired) return;
        abandoned = true;
        reject(new Error("refresh lock wait timed out"));
      }, Math.max(0, deadline - now()));
    });
    try {
      return await Promise.race([queued, timeout]);
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  };
};

const fallbackLock = createFallbackRefreshLock();

export const withRefreshLock = async <T>(
  run: () => Promise<T>,
  locks: RefreshLockManager | undefined = globalThis.navigator?.locks,
  options: RefreshLockOptions = {},
): Promise<T> => {
  if (locks) {
    if (options.waitTimeoutMs === undefined) {
      return locks.request(REFRESH_LOCK_NAME, run);
    }
    // Abortable acquisition wait: aborting while queued rejects
    // without running the callback; aborting after the lock is
    // granted does not interrupt the callback itself.
    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(),
      options.waitTimeoutMs,
    );
    try {
      return await locks.request(
        REFRESH_LOCK_NAME,
        { signal: controller.signal },
        run,
      );
    } finally {
      clearTimeout(timer);
    }
  }
  return fallbackLock(run, options);
};
