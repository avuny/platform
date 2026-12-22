# @avuny/attachment

`AttachmentStore` port ported from books `modules/attachment`:
org-scoped `put/get/delete/deleteMany`, id guard, in-memory adapter
for tests. The books Postgres chunked adapter is product wiring
(it needs the product db schema, D-0006 shape); routes, targets,
archive and retention are ERP product surface, not universal.

Who may import: any product surface or universal package. This
package imports nothing.
