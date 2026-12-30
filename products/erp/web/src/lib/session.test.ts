import { beforeEach, describe, expect, it, vi } from "vitest";

const stubStorage = (initial: Record<string, string>) => {
  const store = new Map(Object.entries(initial));
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
  return store;
};

describe("session generation boundaries", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.unstubAllGlobals();
  });

  it("malformed stored counter fails closed", async () => {
    stubStorage({ "avuny.session-generation": "not-a-number" });
    const { getSessionGeneration } = await import("./session.js");
    expect(String(getSessionGeneration())).toMatch(/^unavailable-/);
  });

  it("MAX_SAFE_INTEGER cannot bump and fails closed", async () => {
    stubStorage({
      "avuny.session-generation": String(Number.MAX_SAFE_INTEGER),
    });
    const { getAccessToken, replaceSession } = await import("./session.js");
    expect(() => replaceSession("token")).toThrow();
    // Epoch publishes before the token installs: a failed publish
    // installs nothing.
    expect(getAccessToken()).toBeNull();
  });

  it("replaceSession publishes the new epoch and installs the token", async () => {
    const store = stubStorage({ "avuny.session-generation": "7" });
    const { getAccessToken, getSessionGeneration, replaceSession } =
      await import("./session.js");
    replaceSession("token-1");
    expect(store.get("avuny.session-generation")).toBe("8");
    expect(getSessionGeneration()).toBe(8);
    expect(getAccessToken()).toBe("token-1");
  });

  it("stale tab: token dropped synchronously when another tab replaces the identity, before any storage event", async () => {
    const store = stubStorage({ "avuny.session-generation": "7" });
    const { getAccessToken, getSessionSnapshot, hasSession, replaceSession } =
      await import("./session.js");
    replaceSession("token-alice");
    expect(getSessionSnapshot()).toEqual({ token: "token-alice", generation: 8 });
    // Tab B signs in as Bob: shared generation bumps, this tab's
    // storage event has not fired. The snapshot must not pair
    // Alice's token with Bob's generation (gate 8218407463).
    store.set("avuny.session-generation", "9");
    expect(getSessionSnapshot()).toEqual({ token: null, generation: 8 });
    expect(getAccessToken()).toBeNull();
    expect(hasSession()).toBe(false);
    // Sticky until hydration/install re-arms this tab: a later
    // tokenless request still tags the dead generation, so its
    // 401 cannot refresh with Bob's cookie.
    expect(getSessionSnapshot()).toEqual({ token: null, generation: 8 });
  });

  it("installRefreshedToken refuses to bind a token to a replacement generation", async () => {
    const store = stubStorage({ "avuny.session-generation": "7" });
    const { getAccessToken, installRefreshedToken, replaceSession } =
      await import("./session.js");
    replaceSession("token-alice");
    store.set("avuny.session-generation", "9");
    expect(installRefreshedToken("token-alice-refreshed", 8)).toBe(false);
    expect(getAccessToken()).toBeNull();
    expect(installRefreshedToken("token-bob", 9)).toBe(true);
    expect(getAccessToken()).toBe("token-bob");
  });

  it("pending replacement marker tags snapshot unrefreshable and blocks refresh install", async () => {
    const store = stubStorage({ "avuny.session-generation": "7" });
    const {
      beginIdentityReplacement,
      endIdentityReplacement,
      getSessionSnapshot,
      installRefreshedToken,
      replaceSession,
    } = await import("./session.js");
    replaceSession("token-alice");
    beginIdentityReplacement();
    const snapshot = getSessionSnapshot();
    expect(snapshot.token).toBe("token-alice");
    expect(String(snapshot.generation)).toMatch(/^pending-/);
    expect(installRefreshedToken("token-bob", 8)).toBe(false);
    endIdentityReplacement();
    expect(getSessionSnapshot()).toEqual({
      token: "token-alice",
      generation: 8,
    });
    expect(store.get("avuny.session-replacement-pending")).toBeUndefined();
  });

  it("pending marker never expires: an ancient marker still fails closed", async () => {
    // Gate 8219687707 finding 1: a TTL reopened the old epoch
    // while the cookie outcome was unknown. A marker stamped
    // long ago must still tag snapshots unrefreshable.
    stubStorage({
      "avuny.session-generation": "7",
      "avuny.session-replacement-pending": "1",
    });
    const { getSessionSnapshot, installRefreshedToken, replaceSession } =
      await import("./session.js");
    replaceSession("token-alice");
    expect(getSessionSnapshot()).toEqual({
      token: "token-alice",
      generation: "pending-1",
    });
    expect(installRefreshedToken("token-bob", 8)).toBe(false);
  });

  it("assertGenerationPublishable probes without publishing an epoch", async () => {
    const store = stubStorage({ "avuny.session-generation": "7" });
    const { assertGenerationPublishable } = await import("./session.js");
    assertGenerationPublishable();
    // The pre-request probe must not invalidate other tabs: only
    // a confirmed identity replacement publishes a new epoch
    // (gate 8205178719 finding 2).
    expect(store.get("avuny.session-generation")).toBe("7");
  });
});
