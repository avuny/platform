import { describe, expect, it } from "vitest";
import {
  cursorQueryKey,
  dedupeOptions,
  nextCursorOf,
  normalizeSearch,
  searchCommit,
  searchParam,
} from "./cursor-core.js";

describe("cursor-core search", () => {
  it("normalizes search by trimming", () => {
    expect(normalizeSearch("  acme ")).toBe("acme");
    expect(normalizeSearch("   ")).toBe("");
  });
  it("commits clearing at once and typing after a pause", () => {
    expect(searchCommit("")).toEqual({ kind: "immediate", value: "" });
    expect(searchCommit("acme")).toEqual({ kind: "debounced", value: "acme" });
  });
  it("omits an empty committed term instead of sending \"\"", () => {
    expect(searchParam("")).toBeUndefined();
    expect(searchParam("acme")).toBe("acme");
  });
});

describe("cursor-core pages", () => {
  it("builds the cache key under the caller's prefix", () => {
    expect(cursorQueryKey(["customers"], "acme", 20)).toEqual([
      "customers",
      "infinite",
      { search: "acme", limit: 20 },
    ]);
    expect(cursorQueryKey([], "", 5)).toEqual([
      "infinite",
      { search: "", limit: 5 },
    ]);
  });
  it("ends pagination on a null or absent cursor", () => {
    expect(nextCursorOf({ items: [], nextCursor: "c2" })).toBe("c2");
    expect(nextCursorOf({ items: [], nextCursor: null })).toBeUndefined();
    expect(nextCursorOf({ items: [] })).toBeUndefined();
  });
  it("dedupes pages by id, first wins", () => {
    const out = dedupeOptions([
      { items: [{ id: "1", label: "A" }, { id: "2", label: "B" }] },
      { items: [{ id: "2", label: "B2" }, { id: "3", label: "C" }] },
    ]);
    expect(out.map((o) => o.label)).toEqual(["A", "B", "C"]);
  });
  it("retains picked option absent from pages, fresh copy wins", () => {
    const selected = { id: "9", label: "Picked" };
    expect(
      dedupeOptions([{ items: [{ id: "1", label: "A" }] }], selected).map(
        (o) => o.id,
      ),
    ).toEqual(["9", "1"]);
    expect(
      dedupeOptions([{ items: [{ id: "9", label: "Picked v2" }] }], selected)[0]
        ?.label,
    ).toBe("Picked v2");
    expect(dedupeOptions([], null)).toEqual([]);
  });
});
