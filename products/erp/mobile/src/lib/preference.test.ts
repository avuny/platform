import { describe, expect, it, vi } from "vitest";
import { commitPreference } from "./preference";

describe("commitPreference", () => {
  it("commits after a successful write", async () => {
    const commit = vi.fn();
    await expect(
      commitPreference(() => Promise.resolve(), commit),
    ).resolves.toBe(true);
    expect(commit).toHaveBeenCalledTimes(1);
  });

  it("does not commit when persistence fails", async () => {
    const commit = vi.fn();
    await expect(
      commitPreference(() => Promise.reject(new Error("store down")), commit),
    ).resolves.toBe(false);
    expect(commit).not.toHaveBeenCalled();
  });
});
