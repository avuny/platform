import { describe, expect, it, vi } from "vitest";
import {
  REFRESH_LOCK_NAME,
  RefreshLockError,
  withRefreshLock,
  type RefreshLockManager,
} from "./refresh-lock.js";

// A lock manager shared by two simulated tabs: requests queue in
// order and never overlap, like navigator.locks across contexts.
const sharedLockManager = (): RefreshLockManager => {
  let tail: Promise<unknown> = Promise.resolve();
  const request = <T>(
    name: string,
    optionsOrCallback: { signal: AbortSignal } | (() => Promise<T>),
    maybeCallback?: () => Promise<T>,
  ): Promise<T> => {
    expect(name).toBe(REFRESH_LOCK_NAME);
    const callback =
      typeof optionsOrCallback === "function"
        ? optionsOrCallback
        : maybeCallback!;
    const run = tail.then(callback, callback);
    tail = run.catch(() => undefined);
    return run;
  };
  return { request } as RefreshLockManager;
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

  it("fails closed without Web Locks, even with shared storage", async () => {
    // Author disposition 8212572211 of gate 8212051671: Web
    // Locks is a hard requirement for cookie writers. Shared
    // storage must not resurrect a lease/bakery fallback — it
    // cannot prove exclusive ownership — so acquisition throws
    // and the callback never runs.
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
      get length() {
        return store.size;
      },
      key: (index: number) => [...store.keys()][index] ?? null,
    });
    vi.stubGlobal("navigator", {});
    let ran = false;
    await expect(
      withRefreshLock(async () => {
        ran = true;
        return true;
      }, undefined),
    ).rejects.toMatchObject({
      name: "RefreshLockError",
      reason: "unavailable",
    });
    expect(ran).toBe(false);
    // Nothing was written to shared storage either: no fallback
    // intent/lease keys.
    expect(store.size).toBe(0);
    vi.unstubAllGlobals();
  });

  it("fails closed without Web Locks when a wait bound is set", async () => {
    vi.stubGlobal("navigator", {});
    let ran = false;
    await expect(
      withRefreshLock(
        async () => {
          ran = true;
          return true;
        },
        undefined,
        { waitTimeoutMs: 20 },
      ),
    ).rejects.toBeInstanceOf(RefreshLockError);
    expect(ran).toBe(false);
    vi.unstubAllGlobals();
  });

  it("bounds native lock acquisition wait with an abortable timeout", async () => {
    // A holder that never releases must not queue the waiter
    // unbounded; the wait aborts, the callback never runs, and
    // the failure is the typed retryable lock error.
    const locks = {
      request: <T>(
        _name: string,
        options: { signal: AbortSignal },
      ): Promise<T> =>
        new Promise<T>((_resolve, reject) => {
          options.signal.addEventListener("abort", () => {
            const error = new Error("aborted");
            error.name = "AbortError";
            reject(error);
          });
        }),
    } as unknown as RefreshLockManager;
    let ran = false;
    await expect(
      withRefreshLock(
        async () => {
          ran = true;
          return true;
        },
        locks,
        { waitTimeoutMs: 20 },
      ),
    ).rejects.toMatchObject({
      name: "RefreshLockError",
      reason: "wait-timeout",
    });
    expect(ran).toBe(false);
  });

  it("does not reclassify a callback AbortError as a wait timeout", async () => {
    // The acquisition bound only governs queueing: once granted,
    // a callback failure is the callback's own, even when it
    // happens to be named AbortError.
    const locks = sharedLockManager();
    await expect(
      withRefreshLock(
        async () => {
          const error = new Error("callback aborted");
          error.name = "AbortError";
          throw error;
        },
        locks,
        { waitTimeoutMs: 1_000 },
      ),
    ).rejects.toThrow("callback aborted");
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
