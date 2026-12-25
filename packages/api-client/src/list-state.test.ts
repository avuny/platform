import { describe, expect, it } from "vitest";
import {
  parseListState,
  serializeListState,
  withCursor,
  withFilter,
  withSearch,
  withSort,
} from "./list-state-core.js";

describe("list state", () => {
  it("round-trips through URLSearchParams, omitting defaults", () => {
    const defaults = { sort: "name", filters: { status: "open" } };
    const state = parseListState(
      new URLSearchParams("q=acme&cursor=c1&f.status=closed&f.owner=me"),
      defaults,
    );
    expect(state).toEqual({
      search: "acme",
      cursor: "c1",
      sort: "name",
      filters: { status: "closed", owner: "me" },
    });
    expect(serializeListState(state, defaults).toString()).toBe(
      "q=acme&cursor=c1&f.status=closed&f.owner=me",
    );
    expect(
      serializeListState(parseListState(new URLSearchParams(), defaults), defaults).toString(),
    ).toBe("");
  });
  it("parses plain route-param records", () => {
    expect(parseListState({ q: "x", "f.kind": "a" }).filters).toEqual({ kind: "a" });
  });
  it("search/filter/sort changes reset cursor; cursor keeps the rest", () => {
    const base = { search: "a", cursor: "c", sort: "name", filters: {} };
    expect(withSearch(base, " b ").cursor).toBeUndefined();
    expect(withSearch(base, " b ").search).toBe("b");
    expect(withFilter(base, "status", "open").cursor).toBeUndefined();
    expect(withFilter({ ...base, filters: { status: "open" } }, "status", undefined).filters).toEqual({});
    expect(withSort(base, "date").cursor).toBeUndefined();
    expect(withCursor(base, "c2")).toEqual({ ...base, cursor: "c2" });
  });
});
