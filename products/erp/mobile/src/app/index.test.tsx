import { describe, expect, it, vi } from "vitest";

// The root index imports expo-router for Redirect and the session module for
// the storage read; the guard under test is its hydration decision, so those
// two native surfaces are stubbed rather than rendered.
vi.mock("expo-router", () => ({ Redirect: () => null }));
vi.mock("expo-secure-store", () => ({
  getItemAsync: vi.fn(async () => null),
  setItemAsync: vi.fn(async () => undefined),
  deleteItemAsync: vi.fn(async () => undefined),
}));

import { routeAfterHydration } from "./index";

describe("the boot guard's hydration decision", () => {
  it("sends a restored session to the tabs shell", async () => {
    await expect(routeAfterHydration(async () => true)).resolves.toBe("/(tabs)");
  });

  it("sends no session to sign-in", async () => {
    await expect(routeAfterHydration(async () => false)).resolves.toBe("/sign-in");
  });

  it("sends a storage read that throws to sign-in, not to a blank root", async () => {
    // This is the branch that turned a blank root into a screen. If it stops
    // redirecting to sign-in, the only thing that notices is a capture cell,
    // and the capture cells are what this work is making green - so the
    // branch is pinned here, through the module the app actually boots.
    await expect(
      routeAfterHydration(async () => {
        throw new Error("SecureStore unavailable");
      }),
    ).resolves.toBe("/sign-in");
  });
});
