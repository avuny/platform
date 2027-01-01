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

Mutator host options (`createFetchMutator`, `./mutator`):

- `baseUrl` (required): same-origin proxy prefix (web) or
  absolute API origin (mobile).
- `getAccessToken`: current memory-only access token, injected
  as `Authorization: Bearer …` unless the caller supplied its own
  Authorization header (caller-authorised requests are never
  rewritten or refreshed).
- `getLocale`: sent as `Accept-Language`; screens still render
  host i18n keys mapped from the stable server code.
- `fetchImpl`: fetch override for tests/non-standard hosts.
- `refreshSession`: host-owned refresh (cookie on web,
  SecureStore token on mobile), called single-flight when a
  request fails with the canonical expired-session 401
  (`UNAUTHENTICATED`) — never for credential endpoints
  (sign-in/sign-up/OTP/refresh), caller-authorised requests, or
  non-replayable bodies. It resolves a `SessionRefreshOutcome`:
  `"refreshed"` (fresh token readable via `getAccessToken`; the
  original request replays exactly once), `"expired"` (refresh
  credential confirmed invalid, e.g. canonical refresh 401, or
  a refresh 403 whose structured code is a definitive
  revocation such as `ACCOUNT_SUSPENDED` — the server has
  already revoked the session before answering it; the session
  expires), or `"transient"` (5xx/network/timeout, and a
  refresh 403 that is a security refusal rather than a
  revocation — e.g. the Origin/CSRF check, which carries
  `INVALID_CREDENTIALS`; the local session is preserved,
  nothing replays, and callers receive a retryable
  `NETWORK_ERROR` instead of the original 401). Classify a
  refresh 403 by its structured error code only, never by
  status alone or message text. Legacy booleans still work (`true` = refreshed,
  `false` = expired); a thrown error counts as transient. Hosts
  should bound the refresh fetch with a timeout and classify
  timeout as transient.
- `getSessionGeneration`: stable identity of the current host
  session (e.g. a counter bumped on sign-in/sign-up/sign-out,
  never on refresh). Requests bind to the generation they
  started in: a request from a replaced identity is never
  refreshed or replayed under the new one. Hosts with account
  switching (or a shared refresh cookie across tabs) must
  provide it; publish the new generation only after the server
  confirms an identity replacement, inside whatever lock
  serializes cookie writes, so a failed sign-in does not
  invalidate other tabs.
- `requireSessionForWrites`: pre-write guard — a mutating
  request with no access token fails locally with
  `UNAUTHENTICATED` instead of reaching the network tokenless.
- `onSessionExpired`: called once per confirmed-expired refresh
  attempt (never for transient failures, not per queued
  request) so the host can clear session state and route to
  sign-in. The mutator itself never navigates.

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
