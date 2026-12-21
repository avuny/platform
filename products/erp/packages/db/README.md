# @avuny/erp-db

ERP schema, migrations and repositories live here. Product-specific by definition: only erp surfaces may import it, and the schema never becomes universal. Shared packages such as `packages/auth` reach this data only through their adapter contract, implemented here/on the erp side — they never import this package or learn a table name. Only db tooling (migration runner config, connection helpers) may later promote to `packages/db-tools`.

Empty placeholder; no code yet.
