import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  customInstance,
  refreshWebSession,
  REFRESH_TIMEOUT_MS,
} from "./api-mutator.js";
import { getAccessToken, setAccessToken } from "./session.js";

// Host-wiring mutation proof (gate 8203568742): removing
// requireSessionForWrites from api-mutator.ts turns this red —
// the tokenless write would reach fetch.
describe("erp web host mutator wiring", () => {
  it("tokenless writes never reach fetch", async () => {
    setAccessToken(null);
    const fetchImpl = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchImpl);
    await expect(
      customInstance({ url: "/things", method: "POST", data: { x: 1 } }),
    ).rejects.toMatchObject({ code: "UNAUTHENTICATED", status: 401 });
    expect(fetchImpl).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

// Gate 8205178719 findings 1+7: only a canonical refresh 401
// expires the session. 503/403/network/timeout are transient:
// session preserved, retryable error surfaced, no replay.
describe("web refresh outcome classification", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
    // Pass-through Web Lock: classification, not locking, is
    // under test here (refresh-lock.test.ts owns serialization).
    vi.stubGlobal("navigator", {
      locks: {
        request: async <T>(_name: string, callback: () => Promise<T>) =>
          callback(),
      },
    });
    setAccessToken("token-old");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it.each([503, 403, 500])(
    "refresh HTTP %i is transient and preserves the session",
    async (status) => {
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => new Response("{}", { status })),
      );
      await expect(refreshWebSession()).resolves.toBe("transient");
      expect(getAccessToken()).toBe("token-old");
    },
  );

  it("refresh network failure is transient and preserves the session", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("fetch failed");
      }),
    );
    await expect(refreshWebSession()).resolves.toBe("transient");
    expect(getAccessToken()).toBe("token-old");
  });

  it("canonical refresh 401 is expired", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ error: "REFRESH_TOKEN_INVALID" }), {
            status: 401,
          }),
      ),
    );
    await expect(refreshWebSession()).resolves.toBe("expired");
  });

  it("malformed refresh success body is transient, not expiry", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 200 })),
    );
    await expect(refreshWebSession()).resolves.toBe("transient");
    expect(getAccessToken()).toBe("token-old");
  });

  it("successful refresh installs the new token", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ accessToken: "token-new" }), {
            status: 200,
          }),
      ),
    );
    await expect(refreshWebSession()).resolves.toBe("refreshed");
    expect(getAccessToken()).toBe("token-new");
  });

  it("stalled refresh times out as transient and releases the lock", async () => {
    // A shared queue lock manager, like navigator.locks across
    // tabs: the second refresh must wait for the first, and the
    // timeout must free it instead of holding the lock forever.
    let tail: Promise<unknown> = Promise.resolve();
    vi.stubGlobal("navigator", {
      locks: {
        request: <T>(_name: string, callback: () => Promise<T>) => {
          const run = tail.then(callback, callback);
          tail = run.catch(() => undefined);
          return run;
        },
      },
    });
    let calls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn((_url: string, init: RequestInit) => {
        calls += 1;
        if (calls > 1) {
          return Promise.resolve(
            new Response(JSON.stringify({ accessToken: "token-after" }), {
              status: 200,
            }),
          );
        }
        // Never settles on its own; only the abort bound ends it.
        return new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener("abort", () => {
            const error = new Error("aborted");
            error.name = "AbortError";
            reject(error);
          });
        });
      }),
    );
    vi.useFakeTimers();
    const stalled = refreshWebSession();
    const queued = refreshWebSession();
    await vi.advanceTimersByTimeAsync(REFRESH_TIMEOUT_MS);
    await expect(stalled).resolves.toBe("transient");
    // Lock released by the timeout: the queued refresh proceeds
    // (it may already have completed during the timer advance).
    await expect(queued).resolves.toBe("refreshed");
    expect(getAccessToken()).toBe("token-after");
  });

  it("host wiring: transient refresh surfaces NETWORK_ERROR, expired clears the token", async () => {
    // Fresh modules: the kit mutator binds fetch at creation, so
    // stub before importing the host wiring.
    vi.resetModules();
    let refreshStatus = 503;
    const fetchImpl = vi.fn(async (url: string) => {
      if (url === "/api/auth/refresh") {
        return new Response("{}", { status: refreshStatus });
      }
      return new Response(
        JSON.stringify({
          error: "UNAUTHENTICATED",
          messageKey: "auth:errors.UNAUTHENTICATED",
        }),
        { status: 401 },
      );
    });
    vi.stubGlobal("fetch", fetchImpl);
    const { customInstance: freshInstance } = await import(
      "./api-mutator.js"
    );
    const freshSession = await import("./session.js");
    freshSession.setAccessToken("token-old");
    // Refresh 503: retryable error, session preserved, no replay
    // (one original attempt + one refresh, nothing more).
    await expect(freshInstance({ url: "/things" })).rejects.toMatchObject({
      code: "NETWORK_ERROR",
    });
    expect(freshSession.getAccessToken()).toBe("token-old");
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    // Refresh 401: session expires, original 401 surfaces.
    refreshStatus = 401;
    await expect(freshInstance({ url: "/things" })).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
      status: 401,
    });
    expect(freshSession.getAccessToken()).toBeNull();
    vi.resetModules();
  });
});
