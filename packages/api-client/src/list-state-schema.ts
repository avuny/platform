// Validated list-state URL parsing (issue #116). Pure: zod from
// @avuny/zod only, no React/router/host imports.
//
// URL state is user-editable and shared by link, so parsing never
// throws and never surfaces a validation error to the screen: an
// invalid value falls back to the default for that field (or is
// dropped), exactly like a missing one. Bounds follow the contracts
// option-list query (search max 100, opaque cursor max 512).
//
// Books-first note: books has no list-state module by this name
// (list state is per-feature there); the param shape (q/cursor/
// sort/f.<key>) is the kit shape from #50, taken unchanged. The zod
// allowlist layer is NEW, named as such — it exists so a feature
// declares its sorts/filters once and stale or hand-edited links
// degrade to defaults instead of sending unknown values to the API.
import { z } from "@avuny/zod";
import {
  FILTER_PREFIX,
  emptyListState,
  type ListState,
  type ListStateDefaults,
} from "./list-state-core.js";

export const LIST_SEARCH_MAX_LENGTH = 100;
export const LIST_CURSOR_MAX_LENGTH = 512;

export interface ListStateSchemaOptions {
  /** Allowlisted sort values; anything else falls back to the default sort. */
  sorts?: readonly string[];
  /**
   * Allowlisted filter keys. A value list allowlists that filter's
   * values; `undefined` accepts any non-empty value. When this option
   * is given, `f.*` params for unlisted keys are dropped. When it is
   * omitted, every `f.*` param is kept (core parse behaviour).
   */
  filters?: Record<string, readonly string[] | undefined>;
  defaults?: ListStateDefaults;
  maxSearchLength?: number;
}

const nonEmpty = (max: number) => z.string().trim().min(1).max(max);

/**
 * Schema for one feature's list-state params. Input is a plain
 * record (route/search params as strings); output is a ListState.
 * Use `parseListStateParams` for URLSearchParams input.
 */
export function createListStateSchema(options: ListStateSchemaOptions = {}) {
  const defaults = options.defaults ?? {};
  const sortSchema = options.sorts?.length
    ? z.enum(options.sorts as [string, ...string[]])
    : nonEmpty(LIST_CURSOR_MAX_LENGTH);
  const raw = z.looseObject({
    q: nonEmpty(options.maxSearchLength ?? LIST_SEARCH_MAX_LENGTH)
      .optional()
      .catch(undefined),
    cursor: nonEmpty(LIST_CURSOR_MAX_LENGTH).optional().catch(undefined),
    sort: sortSchema.optional().catch(undefined),
  });
  return raw.transform((params): ListState => {
    const filters: Record<string, string> = { ...defaults.filters };
    for (const [key, value] of Object.entries(params)) {
      if (!key.startsWith(FILTER_PREFIX)) continue;
      const name = key.slice(FILTER_PREFIX.length);
      if (!name || typeof value !== "string" || !value.trim()) continue;
      if (options.filters && !(name in options.filters)) continue;
      const allowed = options.filters?.[name];
      if (allowed?.length && !allowed.includes(value)) continue;
      filters[name] = value;
    }
    return {
      search: params.q ?? "",
      cursor: params.cursor,
      sort: params.sort ?? defaults.sort,
      filters,
    };
  });
}

/**
 * Parse URLSearchParams or a route-param record into a validated
 * ListState. Never throws: unrecognised input yields the defaults.
 */
export function parseListStateParams(
  params: URLSearchParams | Record<string, string | undefined>,
  options: ListStateSchemaOptions = {},
): ListState {
  const record: Record<string, string | undefined> =
    params instanceof URLSearchParams
      ? Object.fromEntries(params.entries())
      : params;
  const result = createListStateSchema(options).safeParse(record);
  return result.success
    ? result.data
    : emptyListState(options.defaults ?? {});
}
