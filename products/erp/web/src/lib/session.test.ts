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
    const { beginIdentityReplacement } = await import("./session.js");
    expect(() => beginIdentityReplacement()).toThrow();
  });

  it("publishes the new epoch before any credential request", async () => {
    const store = stubStorage({ "avuny.session-generation": "7" });
    const { beginIdentityReplacement, getSessionGeneration } =
      await import("./session.js");
    beginIdentityReplacement();
    expect(store.get("avuny.session-generation")).toBe("8");
    expect(getSessionGeneration()).toBe(8);
  });
});
