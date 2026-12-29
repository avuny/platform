import { describe, expect, it } from "vitest";
import {
  REFRESH_LOCK_NAME,
  withRefreshLock,
  type RefreshLockManager,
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

  it("fails closed when Web Locks is unavailable", async () => {
    // No lock manager: refresh must not run unserialized, or two
    // tabs could present the same cookie and trigger reuse
    // revocation. The callback never fires.
    let ran = false;
    await expect(
      withRefreshLock(async () => {
        ran = true;
        return true;
      }, undefined),
    ).rejects.toThrow("Web Locks unavailable");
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
