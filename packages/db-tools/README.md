# @avuny/db-tools

Universal db tooling migrated from books `packages/db` (client,
connection-retry, timing) and books `scripts/check-migration-ledger.mjs`
(#49). No schema: each product db package owns its tables and passes its
schema in (D-0006, `.agents/rules/30-boundaries.md`).

## Client

```ts
import { createDbClient, type Database } from "@avuny/db-tools"
import * as schema from "./schema/index.js"

export type Db = Database<typeof schema>
export const db = createDbClient(connectionString, schema)
```

Neon HTTP driver for plain queries (bounded fetch, opt-in timing), a
short-lived Neon WebSocket pool per `db.transaction`, local Neon proxy
handling for local Postgres. Behaviour is books-identical; only the
schema moved from a closed-over import to an argument.

Also exported: `retryOnceOnConnectionFailure` (declared read-only /
idempotent operations only), `withBoundedFetch`,
`isConnectionLevelFailure`, timing scope helpers
(`dbTimingEnabled`, `newDbTimingScope`, `runWithDbTiming`,
`recordDbCall`, `timed`, `neonRegionOf`).

## Migration-ledger guard

Node-only, behind a subpath so the root stays Worker-safe:

```ts
import { compareLedger, readJournal, parseApplied } from "@avuny/db-tools/migration-ledger"
```

Or as a CI step, after `pnpm --filter @avuny/db-tools build`:

```sh
node packages/db-tools/dist/check-migration-ledger.js \
  --applied applied.tsv --journal-dir products/erp/packages/db/drizzle
```

`--journal-dir` is required (one drizzle directory per product; books
defaulted to its single `packages/db/drizzle`). Membership semantics,
report format and exit codes (0 match, 1 mismatch, 2 usage) are
books-identical.

Who may import: product db packages and server entrypoints. This
package imports no product code.
