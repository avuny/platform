import { describe, expect, it, vi } from "vitest";
import { commitPreference, createRestoreGuard } from "./preference";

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

describe("createRestoreGuard", () => {
  it("applies a restore that nobody raced", () => {
    const guard = createRestoreGuard();
    const startedAt = guard.start();
    expect(guard.shouldApply(startedAt)).toBe(true);
  });

  it("drops a restore that resolves after the user chose", () => {
    const guard = createRestoreGuard();
    const startedAt = guard.start();
    guard.touch();
    expect(guard.shouldApply(startedAt)).toBe(false);
  });

  it("lets a restore started after the choice apply", () => {
    const guard = createRestoreGuard();
    guard.touch();
    const startedAt = guard.start();
    expect(guard.shouldApply(startedAt)).toBe(true);
  });
});
