import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveGuard } from "./guard.js";
import { createSessionBootstrap } from "./session-bootstrap.js";

// Gate 8205178719 finding 3: reload/deep-link with a valid
// refresh cookie must hydrate before the protected-route guard
// decides. The factory tests pin the bootstrap semantics; the
// route tests at the bottom run the real _authenticated
// beforeLoad against a stubbed refresh endpoint.
describe("createSessionBootstrap", () => {
  it("reload: no memory token, valid cookie refresh hydrates, guard allows", async () => {
    let token: string | null = null;
    const ensure = createSessionBootstrap({
      hasSession: () => token !== null,
      refresh: async () => {
        token = "token-from-cookie";
        return "refreshed";
      },
      getGeneration: () => 1,
    });
    await expect(ensure()).resolves.toBe(true);
    expect(resolveGuard(token !== null, "/dashboard")).toEqual({
      allow: true,
    });
  });

  it("deep link: hydration resolves before the guard, return-to preserved on expiry", async () => {
    const ensure = createSessionBootstrap({
      hasSession: () => false,
      refresh: async () => "expired",
      getGeneration: () => 1,
    });
    await expect(ensure()).resolves.toBe(false);
    expect(resolveGuard(false, "/dashboard")).toEqual({
      allow: false,
      redirectTo: "/sign-in",
      returnTo: "/dashboard",
    });
  });

  it("existing session never refreshes", async () => {
    const refresh = vi.fn(async () => "refreshed" as const);
    const ensure = createSessionBootstrap({
      hasSession: () => true,
      refresh,
      getGeneration: () => 1,
    });
    await expect(ensure()).resolves.toBe(true);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("expired result is cached per generation; identity change re-arms", async () => {
    let generation = 1;
    const refresh = vi.fn(async () => "expired" as const);
    const ensure = createSessionBootstrap({
      hasSession: () => false,
      refresh,
      getGeneration: () => generation,
    });
    await ensure();
    await ensure();
    expect(refresh).toHaveBeenCalledTimes(1);
    // Sign-in in another tab publishes a new epoch: retry.
    generation = 2;
    await ensure();
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("transient failure is not cached: next navigation retries", async () => {
    let token: string | null = null;
    let attempts = 0;
    const ensure = createSessionBootstrap({
      hasSession: () => token !== null,
      refresh: async () => {
        attempts += 1;
        if (attempts === 1) return "transient";
        token = "token-from-cookie";
        return "refreshed";
      },
      getGeneration: () => 1,
    });
    await expect(ensure()).resolves.toBe(false);
    await expect(ensure()).resolves.toBe(true);
    expect(attempts).toBe(2);
  });

  it("concurrent navigations share one in-flight refresh", async () => {
    let token: string | null = null;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const refresh = vi.fn(async () => {
      await gate;
      token = "token-from-cookie";
      return "refreshed" as const;
    });
    const ensure = createSessionBootstrap({
      hasSession: () => token !== null,
      refresh,
      getGeneration: () => 1,
    });
    const first = ensure();
    const second = ensure();
    release();
    await expect(first).resolves.toBe(true);
    await expect(second).resolves.toBe(true);
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});

describe("_authenticated beforeLoad hydration (route wiring)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  const loadRoute = async (refreshStatus: number) => {
    vi.resetModules();
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
    vi.stubGlobal("navigator", {
      // Real browsers always carry userAgent; the layout adapter
      // chain (web-ui/base-ui, dev #324) reads it at import time.
      userAgent: "vitest",
      locks: {
        request: async <T>(
          _name: string,
          optionsOrCallback: unknown,
          maybeCallback?: () => Promise<T>,
        ) =>
          (typeof optionsOrCallback === "function"
            ? (optionsOrCallback as () => Promise<T>)
            : maybeCallback!)(),
      },
    });
    const fetchImpl = vi.fn(async (url: string) => {
      expect(url).toBe("/api/auth/refresh");
      return refreshStatus === 200
        ? new Response(JSON.stringify({ accessToken: "token-hydrated" }), {
            status: 200,
          })
        : new Response("{}", { status: refreshStatus });
    });
    vi.stubGlobal("fetch", fetchImpl);
    const { Route } = await import("../routes/_authenticated.js");
    const { getAccessToken } = await import("./session.js");
    return { Route, getAccessToken, fetchImpl };
  };

  // Explicit timeouts: loadRoute cold-imports the real route +
  // layout chain (dev #324 web-ui/base-ui) inside the test; on a
  // cold CI runner that import alone can exceed the 5s default
  // (exact-head verify timeout at 36ee1fdd, advisory 8247535312).
  it("reload/deep-link with valid cookie: beforeLoad hydrates and allows", async () => {
    const { Route, getAccessToken, fetchImpl } = await loadRoute(200);
    const beforeLoad = Route.options.beforeLoad as (ctx: {
      location: { pathname: string };
    }) => Promise<void>;
    // Fresh module state = browser reload: memory token is null,
    // only the cookie can restore the session.
    expect(getAccessToken()).toBeNull();
    await expect(
      beforeLoad({ location: { pathname: "/dashboard" } }),
    ).resolves.toBeUndefined();
    expect(getAccessToken()).toBe("token-hydrated");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  }, 20_000);

  it("no valid cookie: beforeLoad redirects to sign-in with return-to", async () => {
    const { Route, getAccessToken } = await loadRoute(401);
    const beforeLoad = Route.options.beforeLoad as (ctx: {
      location: { pathname: string };
    }) => Promise<void>;
    const thrown: unknown = await beforeLoad({
      location: { pathname: "/dashboard" },
    }).catch((error: unknown) => error);
    expect(getAccessToken()).toBeNull();
    // TanStack redirect object: carries the target + search.
    expect(JSON.stringify(thrown)).toContain("/sign-in");
    expect(JSON.stringify(thrown)).toContain("/dashboard");
  }, 20_000);
});
