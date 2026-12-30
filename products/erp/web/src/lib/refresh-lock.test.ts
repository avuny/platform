import { describe, expect, it, vi } from "vitest";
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

  it("fails closed without Web Locks or shared storage", async () => {
    // Gate 8210527481 finding 3: without verified exclusive
    // ownership the cookie-writing callback must not run at
    // all — no in-memory-only proceed. (With shared storage
    // the bakery fallback below serializes instead.)
    vi.stubGlobal("localStorage", undefined);
    vi.stubGlobal("navigator", {});
    let ran = false;
    await expect(
      withRefreshLock(async () => {
        ran = true;
        return true;
      }, undefined),
    ).rejects.toThrow("refresh lock storage unavailable");
    expect(ran).toBe(false);
    vi.unstubAllGlobals();
  });

  it("bounds native lock acquisition wait with an abortable timeout", async () => {
    // Gate 8210527481 finding 6: a holder that never releases
    // must not queue the waiter unbounded; the wait aborts and
    // the callback never runs.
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
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(ran).toBe(false);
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
      get length() {
        return store.size;
      },
      key: (index) => [...store.keys()][index] ?? null,
    };
  };
  const fastDeps = (storage: RefreshLockStorage, owner: string) => ({
    storage,
    ownerId: () => owner,
    leaseTtlMs: 2_000,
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
    // Intents released after use.
    expect(storage.store.has(REFRESH_LOCK_LEASE_KEY)).toBe(false);
    expect(
      [...storage.store.keys()].filter((key) =>
        key.startsWith(`${REFRESH_LOCK_LEASE_KEY}.intent.`),
      ),
    ).toEqual([]);
  });

  it("ignores an expired intent from a crashed tab", async () => {
    const storage = sharedStorage();
    storage.store.set(
      `${REFRESH_LOCK_LEASE_KEY}.intent.crashed-tab`,
      JSON.stringify({
        owner: "crashed-tab",
        ticket: 1,
        expiresAt: Date.now() - 1,
      }),
    );
    const tab = createFallbackRefreshLock(fastDeps(storage, "tab-a"));
    await expect(tab(async () => "ran")).resolves.toBe("ran");
  });

  it("fails closed with no storage: callback never runs", async () => {
    // Gate 8210527481 finding 3: in-memory-only serialization
    // cannot exclude another tab, so it is not ownership.
    const lock = createFallbackRefreshLock({ storage: null });
    let ran = false;
    await expect(
      lock(async () => {
        ran = true;
      }),
    ).rejects.toThrow("refresh lock storage unavailable");
    expect(ran).toBe(false);
  });

  it("fails closed when the intent write throws", async () => {
    const storage = sharedStorage();
    storage.setItem = () => {
      throw new Error("storage full");
    };
    const tab = createFallbackRefreshLock(fastDeps(storage, "tab-a"));
    let ran = false;
    await expect(
      tab(async () => {
        ran = true;
      }),
    ).rejects.toThrow("storage full");
    expect(ran).toBe(false);
  });

  it("fails closed when the intent write cannot be verified", async () => {
    // A setItem that silently drops the write leaves this tab
    // invisible to contenders: unverified ownership must throw
    // instead of proceeding (gate 8210527481 finding 3).
    const storage = sharedStorage();
    storage.setItem = () => undefined;
    const tab = createFallbackRefreshLock(fastDeps(storage, "tab-a"));
    let ran = false;
    await expect(
      tab(async () => {
        ran = true;
      }),
    ).rejects.toThrow("could not be verified");
    expect(ran).toBe(false);
  });

  it("stale contender cannot overwrite the verified holder", async () => {
    // Gate 8210527481 finding 3 interleaving: tab B observed an
    // empty store before tab A claimed the lock, and only
    // attempts acquisition after A is inside its callback. B
    // publishes its own intent key — it cannot overwrite A's
    // claim — sees A's smaller ticket, and waits.
    const storage = sharedStorage();
    const tabA = createFallbackRefreshLock(fastDeps(storage, "tab-a"));
    const tabB = createFallbackRefreshLock(fastDeps(storage, "tab-b"));
    expect(storage.store.size).toBe(0); // B's stale empty read.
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
    await vi.waitFor(() => expect(events).toEqual(["a-start"]));
    const holderIntent = storage.store.get(
      `${REFRESH_LOCK_LEASE_KEY}.intent.tab-a`,
    );
    expect(holderIntent).toBeDefined();
    const b = tabB(async () => {
      events.push("b-start");
      return "b";
    });
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(events).toEqual(["a-start"]);
    // A's claim is untouched by B's attempt.
    expect(
      storage.store.get(`${REFRESH_LOCK_LEASE_KEY}.intent.tab-a`),
    ).toBe(holderIntent);
    releaseFirst();
    await expect(a).resolves.toBe("a");
    await expect(b).resolves.toBe("b");
    expect(events).toEqual(["a-start", "a-end", "b-start"]);
  });

  it("bounds fallback acquisition wait; timeout never runs the callback", async () => {
    const storage = sharedStorage();
    const tabA = createFallbackRefreshLock(fastDeps(storage, "tab-a"));
    const tabB = createFallbackRefreshLock({
      ...fastDeps(storage, "tab-b"),
      waitMs: 40,
    });
    let releaseFirst!: () => void;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    const a = tabA(async () => {
      await firstGate;
      return "a";
    });
    let ran = false;
    await expect(
      tabB(async () => {
        ran = true;
        return "b";
      }),
    ).rejects.toThrow("refresh lock wait timed out");
    expect(ran).toBe(false);
    releaseFirst();
    await expect(a).resolves.toBe("a");
    // The timed-out contender left no intent behind.
    await expect(tabB(async () => "b-after")).resolves.toBe("b-after");
  });

  it("wait timeout during acquisition never runs the callback late", async () => {
    const storage = sharedStorage();
    const tabA = createFallbackRefreshLock(fastDeps(storage, "tab-a"));
    let releaseSleep!: () => void;
    const tabB = createFallbackRefreshLock({
      ...fastDeps(storage, "tab-b"),
      sleep: () =>
        new Promise<void>((resolve) => {
          releaseSleep = resolve;
        }),
    });
    let releaseFirst!: () => void;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    const a = tabA(async () => {
      await firstGate;
      return "a";
    });
    let ran = false;
    const b = tabB(
      async () => {
        ran = true;
        return "b";
      },
      { waitTimeoutMs: 30 },
    );
    // B is parked in its poll sleep; the wait bound expires and
    // B's caller is released before A releases the lock.
    const bTimedOut = expect(b).rejects.toThrow(
      "refresh lock wait timed out",
    );
    await vi.waitFor(() => expect(releaseSleep).toBeDefined());
    await bTimedOut;
    releaseFirst();
    await expect(a).resolves.toBe("a");
    releaseSleep();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(ran).toBe(false);
  });

  it("releases the intent when the callback throws", async () => {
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
