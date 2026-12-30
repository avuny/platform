import { describe, expect, it } from "vitest";
import {
  createFallbackRefreshLock,
  REFRESH_LOCK_LEASE_KEY,
  REFRESH_LOCK_NAME,
  withRefreshLock,
  type RefreshLockManager,
  type RefreshLockStorage,
} from "./refresh-lock.js";

// A lock manager shared by two simulated tabs: requests queue in
// order and never overlap, like navigator.locks across contexts.
const sharedLockManager = (): RefreshLockManager => {
  let tail: Promise<unknown> = Promise.resolve();
  return {
    request<T>(name: string, callback: () => Promise<T>): Promise<T> {
      expect(name).toBe(REFRESH_LOCK_NAME);
      const run = tail.then(callback, callback);
      tail = run.catch(() => undefined);
      return run;
    },
  };
};

describe("withRefreshLock", () => {
  it("serializes refresh across independent tab contexts", async () => {
    const locks = sharedLockManager();
    const events: string[] = [];
    let releaseFirst!: () => void;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    const tabA = withRefreshLock(async () => {
      events.push("a-start");
      await firstGate;
      events.push("a-end");
      return "a";
    }, locks);
    const tabB = withRefreshLock(async () => {
      events.push("b-start");
      return "b";
    }, locks);
    await Promise.resolve();
    // Tab B must not start while tab A holds the refresh lock:
    // simultaneous presentation of one refresh cookie is the
    // reuse-revocation path the lock exists to prevent.
    expect(events).toEqual(["a-start"]);
    releaseFirst();
    await expect(tabA).resolves.toBe("a");
    await expect(tabB).resolves.toBe("b");
    expect(events).toEqual(["a-start", "a-end", "b-start"]);
  });

  it("falls back to serialization when Web Locks is unavailable", async () => {
    // Gate 8205178719 finding 6: no Web Locks must not mean no
    // sign-in. The fallback runs the callback serialized
    // (in-memory queue here; lease across tabs below).
    let ran = false;
    await expect(
      withRefreshLock(async () => {
        ran = true;
        return true;
      }, undefined),
    ).resolves.toBe(true);
    expect(ran).toBe(true);
  });

  it("releases the lock when refresh throws", async () => {
    const locks = sharedLockManager();
    await expect(
      withRefreshLock(async () => {
        throw new Error("refresh failed");
      }, locks),
    ).rejects.toThrow("refresh failed");
    await expect(withRefreshLock(async () => "next", locks)).resolves.toBe(
      "next",
    );
  });
});

describe("fallback refresh lock (no Web Locks)", () => {
  const sharedStorage = (): RefreshLockStorage & {
    store: Map<string, string>;
  } => {
    const store = new Map<string, string>();
    return {
      store,
      getItem: (k) => store.get(k) ?? null,
      setItem: (k, v) => void store.set(k, v),
      removeItem: (k) => void store.delete(k),
    };
  };
  const fastDeps = (storage: RefreshLockStorage, owner: string) => ({
    storage,
    ownerId: () => owner,
    leaseTtlMs: 2_000,
    settleMs: 5,
    pollMs: 5,
    waitMs: 5_000,
  });

  it("serializes two tabs sharing storage via the lease", async () => {
    const storage = sharedStorage();
    const tabA = createFallbackRefreshLock(fastDeps(storage, "tab-a"));
    const tabB = createFallbackRefreshLock(fastDeps(storage, "tab-b"));
    const events: string[] = [];
    let releaseFirst!: () => void;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    const a = tabA(async () => {
      events.push("a-start");
      await firstGate;
      events.push("a-end");
      return "a";
    });
    const b = tabB(async () => {
      events.push("b-start");
      return "b";
    });
    // Give tab B time to contend: it must wait on the lease, so
    // the two tabs never present the refresh cookie concurrently.
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(events).toEqual(["a-start"]);
    releaseFirst();
    await expect(a).resolves.toBe("a");
    await expect(b).resolves.toBe("b");
    expect(events).toEqual(["a-start", "a-end", "b-start"]);
    // Lease released after use.
    expect(storage.store.has(REFRESH_LOCK_LEASE_KEY)).toBe(false);
  });

  it("takes over an expired lease from a crashed tab", async () => {
    const storage = sharedStorage();
    storage.store.set(
      REFRESH_LOCK_LEASE_KEY,
      JSON.stringify({ owner: "crashed-tab", expiresAt: Date.now() - 1 }),
    );
    const tab = createFallbackRefreshLock(fastDeps(storage, "tab-a"));
    await expect(tab(async () => "ran")).resolves.toBe("ran");
  });

  it("serializes within one context with no storage at all", async () => {
    const lock = createFallbackRefreshLock({ storage: null });
    const events: string[] = [];
    let releaseFirst!: () => void;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    const first = lock(async () => {
      events.push("first-start");
      await firstGate;
      events.push("first-end");
    });
    const second = lock(async () => {
      events.push("second-start");
    });
    await Promise.resolve();
    expect(events).toEqual(["first-start"]);
    releaseFirst();
    await first;
    await second;
    expect(events).toEqual(["first-start", "first-end", "second-start"]);
  });

  it("releases the lease when the callback throws", async () => {
    const storage = sharedStorage();
    const tab = createFallbackRefreshLock(fastDeps(storage, "tab-a"));
    await expect(
      tab(async () => {
        throw new Error("refresh failed");
      }),
    ).rejects.toThrow("refresh failed");
    expect(storage.store.has(REFRESH_LOCK_LEASE_KEY)).toBe(false);
    await expect(tab(async () => "next")).resolves.toBe("next");
  });
});
