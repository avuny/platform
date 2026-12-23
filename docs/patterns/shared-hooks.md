# Pattern: shared feature hooks

Create once in the product features `shared/` (promote to universal
only at second product need); every module uses them, none rewrites
them. Rules: `.agents/rules/70-frontend.md`.

## Types

```ts
export type FieldCopy = { label: string; placeholder?: string }
export type ActionIcon = "view" | "edit" | "delete"
export type Action = { id: string; icon: ActionIcon; label: string;
  destructive?: boolean; disabled?: boolean; onSelect: () => void }
export type PaginationCopy = {
  navLabel: string; previous: string; next: string;
  rowsPerPage: string;
  summary: (r: { from: number; to: number; total: number }) => string;
  pageOf: (page: number, pageCount: number) => string;
  pageLabel: (page: number) => string;
}
```

Arabic plurals/digits are owned by the i18n formatter behind these
functions (D-0004); hooks never concatenate sentences.

## Hooks

- `useListState<Scope>(initialScope, initialPageSize = 20)` ->
  `{ scope, search, page, pageSize, setPagination, setScope,
  setSearch }`; scope/search changes reset to page 1. On web the
  backing store syncs scope/search/pagination to the URL; mobile
  may keep state or an injected adapter. Same API shape both.
- `useStepBackOnEmptyPage(list, { isLoading, itemCount })` steps
  back one page when the last row of the last page is deleted.
- `useServerAction()` -> `{ errorMessage, isPending, run, reset }`;
  `run` clears error, sets pending, returns `true`/`false`, always
  clears pending. Error text from `parseApiError` (server-localized
  message), generic key as fallback.
- `useConfirmAction<T>(action)` on `useServerAction` ->
  `{ target, open, cancel, confirm, isPending, errorMessage }`;
  confirm guards null/pending, clears target only on success — the
  dialog stays open on error. This is the `deletion` object screens
  consume.
- `useAbilities(orgId, PERMISSIONS)` -> boolean per key from the
  permission snapshot (deny beats allow, owner full, non-member
  none). Keys a module-level constant. Show/hide only; the server
  enforces. No data yet = all false (deny-by-default UI). Lives in
  `permissions-api.ts` so the api-client boundary holds.
- `usePaginationCopy()` memoizes `PaginationCopy` from `common`
  keys `pagination.nav/previous/next/rowsPerPage/summary/pageOf/goTo`.

## Common strings (keys; translations in i18n)

`actions.view/edit/delete/cancel`, `errors.generic`,
`pagination.*` above, `combobox.*` (async-combobox pattern).
en/ar parity is a test in the i18n home, plural suffixes
`_zero/_one/_two/_few/_many/_other` stripped before comparing.
