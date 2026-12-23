import { describe, expect, it } from "vitest";
import { dedupeOptions, normalizeSearch } from "./cursor.js";

describe("cursor options core", () => {
  it("normalizes search by trimming", () => {
    expect(normalizeSearch("  acme ")).toBe("acme");
    expect(normalizeSearch("   ")).toBe("");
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
    expect(dedupeOptions([{ items: [{ id: "1", label: "A" }] }], selected).map((o) => o.id)).toEqual(["9", "1"]);
    expect(
      dedupeOptions([{ items: [{ id: "9", label: "Picked v2" }] }], selected)[0]?.label,
    ).toBe("Picked v2");
  });
});
