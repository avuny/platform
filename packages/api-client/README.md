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
