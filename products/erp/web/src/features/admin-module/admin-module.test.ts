import { describe, expect, it } from "vitest";
import { resolveAdminAccess } from "./admin-access.js";
import {
  adminListDefaults,
  parseAdminListState,
  toAdminListSearch,
} from "./admin-list-state.js";

describe("admin access decision", () => {
  it("allows only when the required permission key is granted", () => {
    expect(resolveAdminAccess(["admin:read"], "admin:read")).toEqual({
      allow: true,
    });
    expect(resolveAdminAccess(["admin:read"], "admin:write")).toEqual({
      allow: false,
      messageKey: "admin.accessDenied",
    });
  });

  it("denies with a message key when no keys are granted yet", () => {
    expect(resolveAdminAccess(undefined, "admin:read")).toEqual({
      allow: false,
      messageKey: "admin.accessDenied",
    });
    expect(resolveAdminAccess([], "admin:read").allow).toBe(false);
  });
});

describe("admin list state in URL", () => {
  it("parses query, page and pageSize, clamping pageSize", () => {
    expect(
      parseAdminListState(new URLSearchParams("q= acme &page=3&pageSize=500")),
    ).toEqual({ query: "acme", page: 3, pageSize: 100 });
  });

  it("falls back to defaults for missing or invalid values", () => {
    expect(parseAdminListState(new URLSearchParams(""))).toEqual(
      adminListDefaults,
    );
    expect(
      parseAdminListState(new URLSearchParams("page=0&pageSize=-4")),
    ).toEqual(adminListDefaults);
  });

  it("serialises omitting defaults and round-trips", () => {
    expect(toAdminListSearch(adminListDefaults)).toEqual({});
    const state = { query: "acme", page: 2, pageSize: 50 };
    expect(
      parseAdminListState(new URLSearchParams(toAdminListSearch(state))),
    ).toEqual(state);
  });
});
