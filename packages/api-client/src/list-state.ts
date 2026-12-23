// Headless list state (issue #50 kit train). No books precedent by
// this name — list state is per-feature there; this is a new kit
// hook, named as such. Rule (70-frontend): list state lives in the
// URL on web; sorting only where the API can sort. The kit owns the
// state shape + (de)serialisation; the host injects the sync adapter
// (web router search params, mobile navigation params) — shared
// code never navigates.
import { useCallback, useState } from "react";

export interface ListState {
  search: string;
  cursor?: string;
  sort?: string;
  filters: Record<string, string>;
}

export interface ListStateDefaults {
  sort?: string;
  filters?: Record<string, string>;
}

export const emptyListState = (defaults: ListStateDefaults = {}): ListState => ({
  search: "",
  sort: defaults.sort,
  filters: { ...defaults.filters },
});

const FILTER_PREFIX = "f.";

/** Parse from URLSearchParams or a plain record (route params). */
export function parseListState(
  params: URLSearchParams | Record<string, string | undefined>,
  defaults: ListStateDefaults = {},
): ListState {
  const get = (key: string): string | undefined =>
    params instanceof URLSearchParams
      ? (params.get(key) ?? undefined)
      : params[key];
  const filters: Record<string, string> = { ...defaults.filters };
  const entries =
    params instanceof URLSearchParams
      ? [...params.entries()]
      : Object.entries(params).filter(
          (e): e is [string, string] => e[1] !== undefined,
        );
  for (const [key, value] of entries) {
    if (key.startsWith(FILTER_PREFIX) && value) {
      filters[key.slice(FILTER_PREFIX.length)] = value;
    }
  }
  return {
    search: get("q") ?? "",
    cursor: get("cursor") || undefined,
    sort: get("sort") || defaults.sort,
    filters,
  };
}

/** Serialise, omitting empties and values equal to the defaults. */
export function serializeListState(
  state: ListState,
  defaults: ListStateDefaults = {},
): URLSearchParams {
  const params = new URLSearchParams();
  if (state.search) params.set("q", state.search);
  if (state.cursor) params.set("cursor", state.cursor);
  if (state.sort && state.sort !== defaults.sort) {
    params.set("sort", state.sort);
  }
  for (const [key, value] of Object.entries(state.filters)) {
    if (value && value !== defaults.filters?.[key]) {
      params.set(`${FILTER_PREFIX}${key}`, value);
    }
  }
  return params;
}

/** Changing search/filters/sort invalidates any cursor. */
export const withSearch = (state: ListState, search: string): ListState => ({
  ...state,
  search: search.trim(),
  cursor: undefined,
});
export const withFilter = (
  state: ListState,
  key: string,
  value: string | undefined,
): ListState => {
  const filters = { ...state.filters };
  if (value) filters[key] = value;
  else delete filters[key];
  return { ...state, filters, cursor: undefined };
};
export const withSort = (
  state: ListState,
  sort: string | undefined,
): ListState => ({ ...state, sort, cursor: undefined });
export const withCursor = (
  state: ListState,
  cursor: string | undefined,
): ListState => ({ ...state, cursor });

export interface ListStateAdapter {
  read: () => URLSearchParams | Record<string, string | undefined>;
  /** Host writes params to URL/route; kit never navigates itself. */
  write: (params: URLSearchParams) => void;
}

export function useListState(
  adapter: ListStateAdapter,
  defaults: ListStateDefaults = {},
) {
  const [state, setState] = useState<ListState>(() =>
    parseListState(adapter.read(), defaults),
  );
  const update = useCallback(
    (next: ListState) => {
      setState(next);
      adapter.write(serializeListState(next, defaults));
    },
    [adapter, defaults],
  );
  return {
    state,
    setSearch: (search: string) => update(withSearch(state, search)),
    setFilter: (key: string, value: string | undefined) =>
      update(withFilter(state, key, value)),
    setSort: (sort: string | undefined) => update(withSort(state, sort)),
    setCursor: (cursor: string | undefined) =>
      update(withCursor(state, cursor)),
    reset: () => update(emptyListState(defaults)),
  };
}
