// Pure cursor-options core (issue #127, following the #116
// pure-entry pattern): the search/dedupe/query-key logic behind
// `useCursorOptions` with no React or react-query imports, for
// server, tests and non-React hosts. `./cursor` wraps this in the
// hook and re-exports it. Books shape: AsyncCombobox consumes an
// AsyncOptionsSource built from a *-options endpoint (debounced
// search, cursor pagination, cache per search term, nothing
// fetched until opened); combobox rendering belongs to
// web-ui/mobile-ui. Only a surface's *-api.ts wrapper supplies
// fetchPage — this module never sees a generated client.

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

/**
 * How a normalised search term commits: clearing applies at once,
 * typing waits for a pause (the hook owns the timer).
 */
export type SearchCommit =
  | { kind: "immediate"; value: "" }
  | { kind: "debounced"; value: string };

export function searchCommit(next: string): SearchCommit {
  return next === ""
    ? { kind: "immediate", value: "" }
    : { kind: "debounced", value: next };
}

/** Committed term as an API argument; empty is omitted, never "". */
export const searchParam = (committed: string): string | undefined =>
  committed || undefined;

/**
 * Cache key for one search's cursor pages: every search/page lives
 * under the caller's prefix for invalidation.
 */
export function cursorQueryKey(
  queryKey: readonly unknown[],
  committed: string,
  limit: number,
): readonly unknown[] {
  return [...queryKey, "infinite", { search: committed, limit }];
}

/** Next page cursor; a null/absent cursor ends pagination. */
export function nextCursorOf<TOption extends ComboboxOption>(
  lastPage: OptionsPage<TOption>,
): string | undefined {
  return lastPage.nextCursor ?? undefined;
}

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
