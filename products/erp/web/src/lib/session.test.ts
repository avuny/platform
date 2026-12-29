import { describe, expect, it, vi } from "vitest";
import {
  beginIdentityReplacement,
  getSessionGeneration,
} from "./session.js";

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
  it("malformed stored counter fails closed", () => {
    stubStorage({ "avuny.session-generation": "not-a-number" });
    expect(String(getSessionGeneration())).toMatch(/^unavailable-/);
    vi.unstubAllGlobals();
  });

  it("MAX_SAFE_INTEGER cannot bump and fails closed", () => {
    stubStorage({
      "avuny.session-generation": String(Number.MAX_SAFE_INTEGER),
    });
    expect(() => beginIdentityReplacement()).toThrow();
    vi.unstubAllGlobals();
  });

  it("publishes the new epoch before any credential request", () => {
    const store = stubStorage({ "avuny.session-generation": "7" });
    beginIdentityReplacement();
    expect(store.get("avuny.session-generation")).toBe("8");
    expect(getSessionGeneration()).toBe(8);
    vi.unstubAllGlobals();
  });
});
