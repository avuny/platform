// Headless cursor-options hook (issue #50 kit train; pure core
// split out in issue #127). The logic lives in `./cursor-core`
// (no React); this module owns only the React/react-query wiring:
// debounced search, cursor pages, picked-option retention,
// nothing fetched until opened. Combobox rendering belongs to
// web-ui/mobile-ui; only a surface's *-api.ts wrapper supplies
// fetchPage — this module never sees a generated client.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import {
  cursorQueryKey,
  dedupeOptions,
  nextCursorOf,
  normalizeSearch,
  searchCommit,
  searchParam,
  type AsyncOptionsSource,
  type ComboboxOption,
  type FetchOptionsPage,
} from "./cursor-core.js";

export * from "./cursor-core.js";

export interface UseCursorOptionsArgs<TOption extends ComboboxOption> {
  /** Cache prefix; every search/page lives under it for invalidation. */
  queryKey: readonly unknown[];
  fetchPage: FetchOptionsPage<TOption>;
  limit?: number;
  debounceMs?: number;
  staleTime?: number;
  enabled?: boolean;
  selected?: TOption | null;
}

export function useCursorOptions<TOption extends ComboboxOption>({
  queryKey,
  fetchPage,
  limit = 20,
  debounceMs = 300,
  staleTime = 60_000,
  enabled = true,
  selected,
}: UseCursorOptionsArgs<TOption>): AsyncOptionsSource<TOption> {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [committed, setCommitted] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const onSearchChange = useCallback(
    (text: string) => {
      const next = normalizeSearch(text);
      setSearch(next);
      clearTimeout(timer.current);
      // Clearing applies at once; typing waits for a pause.
      const commit = searchCommit(next);
      if (commit.kind === "immediate") setCommitted(commit.value);
      else timer.current = setTimeout(() => setCommitted(commit.value), debounceMs);
    },
    [debounceMs],
  );
  useEffect(() => () => clearTimeout(timer.current), []);
  const onOpenChange = useCallback(
    (next: boolean) => {
      setOpen(next);
      if (!next) onSearchChange("");
    },
    [onSearchChange],
  );
  const query = useInfiniteQuery({
    queryKey: cursorQueryKey(queryKey, committed, limit),
    queryFn: ({ pageParam, signal }) =>
      fetchPage({
        cursor: pageParam,
        search: searchParam(committed),
        limit,
        signal,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextCursorOf,
    enabled: enabled && open,
    staleTime,
    placeholderData: keepPreviousData,
  });
  const options = useMemo(
    () => dedupeOptions(query.data?.pages ?? [], selected),
    [query.data, selected],
  );
  const { fetchNextPage, refetch } = query;
  const loadMore = useCallback(() => void fetchNextPage(), [fetchNextPage]);
  const retry = useCallback(() => void refetch(), [refetch]);
  return {
    options,
    isLoading: query.isLoading,
    isSearching: search !== committed || query.isPlaceholderData,
    isError: query.isError,
    // Never page through the previous search's cursor while its
    // results are only a placeholder.
    hasNextPage: query.hasNextPage && !query.isPlaceholderData,
    isFetchingNextPage: query.isFetchingNextPage,
    fetchNextPage: loadMore,
    retry,
    search,
    onSearchChange,
    onOpenChange,
  };
}
