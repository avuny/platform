// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useListState, type ListStateAdapter } from "./list-state.js";

function setup(initial = "cursor=abc") {
  const writes: string[] = [];
  const adapter: ListStateAdapter = {
    read: () => new URLSearchParams(initial),
    write: vi.fn((params: URLSearchParams) => {
      writes.push(params.toString());
    }),
  };
  const hook = renderHook(() => useListState(adapter));
  return { ...hook, adapter, writes };
}

describe("useListState", () => {
  it("composes rapid same-render search + filter + sort, clearing cursor", () => {
    const { result, writes } = setup();
    act(() => {
      result.current.setSearch("acme");
      result.current.setFilter("status", "open");
      result.current.setSort("name");
    });
    expect(result.current.state).toEqual({
      search: "acme",
      cursor: undefined,
      sort: "name",
      filters: { status: "open" },
    });
    // One adapter write per transition; the last carries all three.
    expect(writes).toHaveLength(3);
    const last = new URLSearchParams(writes[2]);
    expect(last.get("q")).toBe("acme");
    expect(last.get("f.status")).toBe("open");
    expect(last.get("sort")).toBe("name");
    expect(last.get("cursor")).toBeNull();
  });

  it("setCursor composes, then a search change clears it", () => {
    const { result } = setup("");
    act(() => {
      result.current.setFilter("status", "open");
      result.current.setCursor("next-page");
    });
    expect(result.current.state.cursor).toBe("next-page");
    expect(result.current.state.filters).toEqual({ status: "open" });
    act(() => result.current.setSearch("acme"));
    expect(result.current.state.cursor).toBeUndefined();
    expect(result.current.state.filters).toEqual({ status: "open" });
  });

  it("reset returns to defaults and writes empty params", () => {
    const { result, writes } = setup("q=acme&f.status=open");
    act(() => result.current.reset());
    expect(result.current.state).toEqual({
      search: "",
      sort: undefined,
      filters: {},
    });
    expect(writes.at(-1)).toBe("");
  });
});
