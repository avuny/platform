# @avuny/utils

Server-side utility helpers migrated from books `packages/utils`,
behaviour identical, internal layout split by purpose
(`result/`, `response/`, `http/`, `pagination/`, `errors/`,
`schema/`, `enum/`, `sorting/`, `auth/`). Public API is the
package root export only.

Note: not runtime-agnostic — cursor helpers use Node `Buffer` and
cookie options read `process.env.NODE_ENV`, as in books. Wording
corrected during migration; behaviour unchanged.

Who may import: any product surface or universal package. This
package imports only `@avuny/zod` and never product code.
