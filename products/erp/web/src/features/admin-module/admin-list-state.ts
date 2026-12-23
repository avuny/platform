// Admin list state lives in the URL (issue #39; frontend-standards
// list-state-in-URL), never in component state alone. Pure
// parse/serialise so route search validation and tests share one
// shape; defaults are omitted from the URL so shared links stay
// short and stable.
export interface AdminListState {
  query: string;
  page: number;
  pageSize: number;
}

export const adminListDefaults: AdminListState = {
  query: "",
  page: 1,
  pageSize: 25,
};

const maxPageSize = 100;

const positiveInt = (value: string | null, fallback: number): number => {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
};

export const parseAdminListState = (
  search: URLSearchParams,
): AdminListState => ({
  query: search.get("q")?.trim() ?? adminListDefaults.query,
  page: positiveInt(search.get("page"), adminListDefaults.page),
  pageSize: Math.min(
    positiveInt(search.get("pageSize"), adminListDefaults.pageSize),
    maxPageSize,
  ),
});

export const toAdminListSearch = (
  state: AdminListState,
): Record<string, string> => {
  const search: Record<string, string> = {};
  const query = state.query.trim();
  if (query) search.q = query;
  if (state.page !== adminListDefaults.page) search.page = String(state.page);
  if (state.pageSize !== adminListDefaults.pageSize) {
    search.pageSize = String(state.pageSize);
  }
  return search;
};
