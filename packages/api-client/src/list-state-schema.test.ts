import { describe, expect, it } from "vitest";
import { serializeListState } from "./list-state-core.js";
import { createListStateSchema, parseListStateParams } from "./list-state-schema.js";

const options = {
  sorts: ["name", "createdAt"],
  filters: { status: ["open", "closed"], owner: undefined },
  defaults: { sort: "name", filters: { status: "open" } },
} as const;

describe("parseListStateParams", () => {
  it("parses allowlisted q/cursor/sort/filters and round-trips", () => {
    const state = parseListStateParams(
      new URLSearchParams("q=acme&cursor=c1&sort=createdAt&f.status=closed&f.owner=me"),
      options,
    );
    expect(state).toEqual({
      search: "acme",
      cursor: "c1",
      sort: "createdAt",
      filters: { status: "closed", owner: "me" },
    });
    expect(serializeListState(state, options.defaults).toString()).toBe(
      "q=acme&cursor=c1&sort=createdAt&f.status=closed&f.owner=me",
    );
  });

  it("invalid sort/filter values and unknown filter keys fall back, never throw", () => {
    const state = parseListStateParams(
      { q: "  x  ", sort: "drop-table", "f.status": "bogus", "f.ghost": "1" },
      options,
    );
    expect(state).toEqual({
      search: "x",
      cursor: undefined,
      sort: "name",
      filters: { status: "open" },
    });
  });

  it("overlong search/cursor are dropped to defaults, not truncated", () => {
    const state = parseListStateParams(
      { q: "a".repeat(101), cursor: "c".repeat(513) },
      options,
    );
    expect(state.search).toBe("");
    expect(state.cursor).toBeUndefined();
  });

  it("without allowlists it keeps core behaviour (any sort/filter)", () => {
    expect(
      parseListStateParams({ sort: "anything", "f.kind": "a" }),
    ).toEqual({
      search: "",
      cursor: undefined,
      sort: "anything",
      filters: { kind: "a" },
    });
  });

  it("empty params yield defaults; schema is reusable directly", () => {
    expect(parseListStateParams(new URLSearchParams(), options)).toEqual({
      search: "",
      cursor: undefined,
      sort: "name",
      filters: { status: "open" },
    });
    const schema = createListStateSchema(options);
    expect(schema.parse({ sort: "name" }).sort).toBe("name");
    expect(schema.parse({ sort: 42 }).sort).toBe("name");
  });
});
