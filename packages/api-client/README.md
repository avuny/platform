# @avuny/api-client

Headless kit around Orval-generated API clients (issue #50).

Generation pipeline (coordinator-confirmed on Fleet Sync #6,
2026-12-23): each product API commits an OpenAPI snapshot
(e.g. `products/erp/api/openapi.json`); each surface owns an
`orval.config.ts` generating into its `src/api/` (books `single`
mode default); the drift step in CI `verify` regenerates snapshot +
clients and fails on any diff. Generated code is never
hand-written or hand-edited.

This package provides the fetch mutator those clients call
(`./mutator`) and messageKey error parsing (`./errors`). Hosts
inject base URL, access-token provider and locale; rendering
belongs to web-ui/mobile-ui.

Kit modules (headless logic only; web-ui/mobile-ui own markup,
hosts own navigation and inject adapters):

- `./form` — `useApiForm` (RHF + resolver + submit; server
  `fieldErrors`/code-mapped fields, else `root.server` messageKey,
  `resetOnCode`). Divergence from books: messageKey only, never
  localized text (D-0004).
- `./form-errors` — pure `mapApiErrorToForm` (issue #116): the same
  mapping with no React/RHF imports, for server, tests and non-RHF
  hosts. `./form` re-exports it.
- `./cursor` — `AsyncOptionsSource` contract + `useCursorOptions`
  (debounced search, cursor pages, picked-option retention) built
  from a `*-api.ts` wrapper's `fetchPage`.
- `./cursor-core` — pure cursor-options logic (issue #127):
  search normalisation/commit decision, page dedupe +
  picked-option retention, query-key shape, no React/react-query.
  `./cursor` wraps and re-exports it.
- `./list-state` — `useListState` hook; host injects the sync
  adapter. No books precedent by this name; new kit logic.
- `./list-state-core` — pure cursor/search/filter/sort state +
  URLSearchParams (de)serialisation, no React (issue #116).
- `./list-state-schema` — zod-validated URL parsing
  (`createListStateSchema` / `parseListStateParams`, issue #116):
  feature declares sort/filter allowlists once; invalid or stale
  params fall back to defaults, never throw. Zod via `@avuny/zod`.
- `./boundary` — render-prop `ApiErrorBoundary`; fallback markup
  is the host's. Re-exports `./boundary-core`.
- `./boundary-core` — pure `classifyBoundaryError` + reset-keys
  comparison (issue #152), no React, for server/tests/non-render
  hosts.

React, react-hook-form and @tanstack/react-query are optional
peers: `./errors`, `./mutator`, `./form-errors`, `./cursor-core`,
`./list-state-core`, `./list-state-schema` and `./boundary-core`
need none of them. Generated
model filenames are Orval camelCase (e.g. `getMe200.ts`), not
kebab-case — generator-owned named divergence; hand-renaming
would violate never-hand-edit generated code.
