# Boundaries

- Dependency arrows point one way: products -> packages. Never
  product -> product, package -> product, or surface -> another
  product's surface. Shared need: extract to `packages/`.
- Surfaces of one product communicate through that product's own
  contracts package (`products/<product>/packages/contracts`).
- Enforced by `packages/lint-config`, not convention.
  CODEOWNERS-required review is deferred to 2027-02-01 by D-0009
  and is not a gate.

## Universal vs product-specific packages

- Universal packages (used by more than one product) live at root
  `packages/`, named `@avuny/<name>`: logic plus its own contract
  (e.g. `packages/auth` demands an adapter; each product implements
  it against its own database). A universal package never imports
  from a product; one that owns tables follows the shared-schema
  exception below.
- Product-specific packages (used by one product's surfaces) live
  inside that product at `products/<product>/packages/`, named
  `@avuny/<product>-<name>` (contracts, db, domain). Only that
  product's surfaces and packages may import them; a product never
  imports another product's packages.
- A package starts product-specific. Promotion to root `packages/`
  is earned at the second real need, never guessed up front and
  never by copying. Needing another product's package is the
  signal to promote first.
- Product schema, migrations and repositories are product-specific
  (`products/<product>/packages/db`) and never become universal.
  Only db tooling (migration runner config, connection helpers,
  test-database setup) may promote, to `packages/db-tools`.
- Exception — shared packages that own tables (auth today, sync
  later): the table *definition* has one home, in the package
  (`@avuny/auth/drizzle`). Each product composes it into its own
  database by re-exporting it from its own db package
  (`@avuny/erp-db`, later workout's). Never redeclare a shared
  package's tables per product; two declarations drift.
  (D-0006, Khaled 2026-12-22.)
- Ownership split: the package owns the definition and any store
  that touches only its own tables. The product owns the database,
  the connection, and the migrations that create those tables in
  its database. Product tables (erp organisations, memberships)
  live in the product db package beside the re-export, never in
  the shared package.
- The composition root (product api) wires package store and
  product code on the same connection/transaction. A shared
  package never imports a product table; a product may reference
  shared tables (e.g. membership -> identity) from its own schema.
- Changing a shared table definition is a package change: every
  consuming product then owes its own migration in its own db
  package. Name that cost in the PR that changes the definition.

## i18n and message translations

- Contracts (universal or product) carry stable error/message
  codes and stable message keys only (e.g. `auth:errors.<CODE>`).
  Contracts never own translations or en/ar message catalogues
  (Khaled, 2026-12-22).
- `@avuny/i18n` owns locale resolution. Catalogues belong to the
  owning package: suite server errors in `server` (`./intl`),
  shared en/ar UI copy in `headless` (`locales/{en,ar}`); product
  registers installed modules only, product-owned copy stays in
  product api intl. En/ar parity enforced; api fills wire `msg`
  or frontends translate the key. (Khaled, PR #426; D-0012.)
- Scalable translations pattern only: no per-language columns
  (`*_ar`/`*_en`) in schema or contracts.

## Migrating packages from books

- Migrate only what is actually used in books. Before migrating,
  verify every exported function, variable, type and file has a
  real consumer in books (search outside the package itself);
  unused exports are abandoned, not migrated — dead code does not
  get a new home. List abandoned items in the PR body as named
  divergences with the usage evidence.
- Naming is universal kebab-case for files and directories
  (`get-enum.ts`, never `getEnum.ts`), whatever the books
  original was called. Renames are named divergences in the PR
  body; exported symbol names stay unchanged unless approved.

## Books first: analyse, don't invent (D-0005)

- Before designing or building anything with a books equivalent,
  analyse the books implementation and its evolution: code, issues,
  decisions, incidents, and the comments explaining why (e.g.
  password hashing #1641, client IP #1685). Books evolved under
  production pressure; its current shape is evidence, not legacy.
- Reuse the proven choice: same algorithm, parameters, formats,
  error codes, statuses, headers and wording unless a divergence
  is named with justification and approved (plan section, owner
  ruling, or decision record). A plan that never checked books
  does not approve a divergence.
- Migration PRs additionally: only books-used exports migrate, unused
  code is abandoned as a named divergence, filenames universal kebab-case (`get-enum.ts`).
- D-0012 target architecture (approved 2027-01-01): ownership,
  schema-only vs runtime deps, composition, stable IDs, gates —
  `docs/architecture/core-infra-suites.md`; no generator writes or
  broad refactoring without owner approval.
- Reviewers reject unnamed divergences from books and ask for the
  books source that was analysed.

## API routes: Hono OpenAPI like books

- Product APIs use Hono OpenAPI exactly like books `apps/server`
  (Khaled, 2026-12-22): `createRoute` definitions (operationId,
  tags, summary, request/response schemas) on `OpenAPIHono`,
  `/openapi.json` + `/docs` swagger UI. Plain hono routes are a
  divergence needing named approval.
- The OpenAPI document is generated at build time and served as
  constant bytes, never built per request in the Worker (books
  #1641: building it cost 444-1,093 ms CPU and 503/1102'd docs).
- Route work follows `.agents/skills/api-hono-routes/SKILL.md`:
  the checklist, the target shape and what must not be copied from
  books live there; this file keeps only the must/must-not sentences
  above.
- `@avuny/hono` (migrating, issue #18) owns `createOpenAPIRouter`,
  the validation hook and `handleResult`; until it lands, local
  equivalents are named dependencies to swap, not new patterns.
