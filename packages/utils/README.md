# @avuny/utils

Server-side utility helpers migrated from books `packages/utils`,
behaviour identical, internal layout split by purpose
(`result/`, `response/`, `http/`, `pagination/`, `schema/`). Public API is the
package root export only.

Note: not runtime-agnostic — cursor helpers use Node `Buffer`, as
in books. Only books-used exports migrated; unused exports were
abandoned as named divergences in the migration PR.

Who may import: any product surface or universal package. This
package imports only `@avuny/zod` and never product code.
