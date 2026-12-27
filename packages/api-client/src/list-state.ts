// React wrapper over the pure list-state core (./list-state-core).
// Hosts that need no hook import the core or ./list-state-schema
// directly and pull in no React.
import { useCallback, useRef, useState } from "react";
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
  // Mirror of the latest committed state, updated synchronously in
  // `update`. Setters compose against it instead of the render-time
  // `state`, so rapid same-render calls (search + filter + sort)
  // cannot overwrite each other with a stale closure. The adapter
  // write stays outside any state updater (updaters must be pure and
  // may be double-invoked), so it fires exactly once per transition.
  const latest = useRef(state);
  const update = useCallback(
    (transition: (prev: ListState) => ListState) => {
      const next = transition(latest.current);
      latest.current = next;
      setState(next);
      adapter.write(serializeListState(next, defaults));
    },
    [adapter, defaults],
  );
  return {
    state,
    setSearch: (search: string) => update((prev) => withSearch(prev, search)),
    setFilter: (key: string, value: string | undefined) =>
      update((prev) => withFilter(prev, key, value)),
    setSort: (sort: string | undefined) =>
      update((prev) => withSort(prev, sort)),
    setCursor: (cursor: string | undefined) =>
      update((prev) => withCursor(prev, cursor)),
    reset: () => update(() => emptyListState(defaults)),
  };
}
