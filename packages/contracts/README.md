# @avuny/contracts

Universal contracts kernel migrated from books (issue #30): `errors`
(api error/validation envelopes) and `common` (identifier/email schema,
option-list schemas). Zod schemas/types and stable error/message keys
only — no message catalogues (i18n owns them), no server code, no
`any`, colocated tests. ERP domain contracts live in
`products/erp/packages/contracts`, not here.

Consumers import subpaths (`@avuny/contracts/errors`,
`@avuny/contracts/common`) or the root barrel. Zod comes from
`@avuny/zod`, never `zod` directly.
