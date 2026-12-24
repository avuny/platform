# tests/postgres

Postgres-backed checks for CI, plus the migration step CI applies before them.
Both are proven by `.github/workflows/postgres.yml` against an ephemeral
`postgres:16` service container with literal throwaway credentials.

- `apply-migrations.mjs` — `pnpm db:migrate:ci`. Applies the `.sql` files in the
  migrations directory (`products/erp/packages/db/drizzle` by default, or
  `MIGRATIONS_DIRS`) in filename order, each in its own transaction with the row
  that records it in `schema_migrations`. It knows nothing about the application
  schema: with no migrations directory it reports nothing to apply and exits 0,
  so it is correct before the first migration exists and after it lands.

  **Handover:** when the package that owns the schema lands its own runner
  (drizzle-kit migrate, for instance), that runner replaces this step in the
  same PR, by repointing `db:migrate:ci` in the root `package.json`. Do not run
  both: two runners apply the same `.sql` files and the second fails on tables
  that already exist.
- `db.test.mjs` — the database answers, is a primary, rolls DDL back in a real
  transaction, records no migration that is not a file in the repo, and holds no
  application table while no migration has run.
- `assert-table.mjs` — fails unless a named table exists; the workflow uses it to
  prove a migration actually created its table.
- `migrations/0000_trivial.sql` — throwaway, creates `ci_probe_migration`. It
  exists so the migrate step is proven against a real migration and not only
  against the absence of one. Nothing in the application uses it; the database
  is deleted with the job.

`pnpm test:postgres` (`scripts/test-postgres.mjs`) skips with exit 0 when
`DATABASE_URL` is unset, so a checkout without a database stays green.

Locally, against a database you are willing to lose:

```sh
export DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5432/ci
pnpm db:migrate:ci                              # no-op while no migrations exist
MIGRATIONS_DIRS=tests/postgres/migrations pnpm db:migrate:ci
pnpm test:postgres
```

Dependencies here are installed on their own, outside the pnpm workspace
(`pnpm --dir tests/postgres install --frozen-lockfile --ignore-workspace`), so
this project adds nothing to the root lockfile.
