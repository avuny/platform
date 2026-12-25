# products/erp/packages/db

ERP schema, migrations, repositories. Inherits books `packages/db`
structure and conventions; deviations named in the PR that makes
them. Auth tables re-exported from `@avuny/auth/drizzle` (one home,
plan section 6) — never redeclare them. Migration numbers allocated
at merge; schema changes need Khaled's gate before migration.
Inherits root, `products/erp/AGENTS.md`, `.agents/rules/`.
Schema/migration work: read `docs/decisions/D-0006-shared-package-schema.md` and `docs/books-migration-map.md` first.
