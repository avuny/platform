// React wrapper over the pure list-state core (./list-state-core).
// Hosts that need no hook import the core or ./list-state-schema
// directly and pull in no React.
import { useCallback, useState } from "react";
import {
  emptyListState,
  parseListState,
  serializeListState,
  withCursor,
  withFilter,
  withSearch,
  withSort,
  type ListState,
  type ListStateDefaults,
} from "./list-state-core.js";

export * from "./list-state-core.js";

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
