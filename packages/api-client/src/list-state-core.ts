// Pure list-state core (issue #116): state shape + URL
// (de)serialisation with no React, router or host imports, so web,
// mobile, server and tests share one implementation. Rule
// (70-frontend): list state lives in the URL on web; sorting only
// where the API can sort. The host injects the sync adapter (web
// router search params, mobile navigation params) — shared code
// never navigates. `useListState` (./list-state) wraps this core;
// validated parsing lives in ./list-state-schema.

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

export const FILTER_PREFIX = "f.";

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
