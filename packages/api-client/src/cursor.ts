// Headless cursor-options source (issue #50 kit train). Books shape:
// AsyncCombobox consumes an AsyncOptionsSource; use-cursor-options
// builds one from a *-options endpoint (debounced search, cursor
// pagination, cache per search term, nothing fetched until opened).
// The source contract + hook are the portable part; combobox
// rendering belongs to web-ui/mobile-ui. Only a surface's *-api.ts
// wrapper supplies fetchPage — this module never sees a generated
// client.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";

export interface ComboboxOption {
  id: string;
  label: string;
  disabled?: boolean;
}

export interface AsyncOptionsSource<TOption extends ComboboxOption> {
  options: TOption[];
  isLoading: boolean;
  isSearching: boolean;
  isError: boolean;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: () => void;
  retry: () => void;
  search: string;
  onSearchChange: (text: string) => void;
  onOpenChange: (open: boolean) => void;
}

export interface OptionsPage<TOption extends ComboboxOption> {
  items: TOption[];
  nextCursor?: string | null;
}

export type FetchOptionsPage<TOption extends ComboboxOption> = (args: {
  cursor: string | undefined;
  /** Already trimmed; undefined when empty (APIs reject ""). */
  search: string | undefined;
  limit: number;
  signal: AbortSignal;
}) => Promise<OptionsPage<TOption>>;

/** Trimmed search term; empty means no search filter. */
export const normalizeSearch = (text: string): string => text.trim();

/** Keyset pages should not overlap; dedupe by id, first wins. */
export function dedupeOptions<TOption extends ComboboxOption>(
  pages: readonly OptionsPage<TOption>[],
  selected?: TOption | null,
): TOption[] {
  const byId = new Map<string, TOption>();
  // Picked-option retention: a selected option absent from the
  // current pages (e.g. filtered out) stays present for display.
  if (selected) byId.set(selected.id, selected);
  for (const page of pages) {
    for (const item of page.items) {
      if (!byId.has(item.id) || item.id === selected?.id) {
        byId.set(item.id, item);
      }
    }
  }
  return [...byId.values()];
}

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
      if (next === "") setCommitted("");
      else timer.current = setTimeout(() => setCommitted(next), debounceMs);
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
    queryKey: [...queryKey, "infinite", { search: committed, limit }],
    queryFn: ({ pageParam, signal }) =>
      fetchPage({
        cursor: pageParam,
        search: committed || undefined,
        limit,
        signal,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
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
