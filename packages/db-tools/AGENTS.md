# packages/db-tools

Universal db tooling only: Neon client factory generic over the
product schema, connection retry, db timing, migration-ledger guard.
API: [README.md](README.md).

Single-owner package. Products depend on it; it never imports from
products, and it owns no tables or schema (D-0006). Changes are their
own PR with all consumers green.
Inherits root `AGENTS.md` and `.agents/rules/`.
