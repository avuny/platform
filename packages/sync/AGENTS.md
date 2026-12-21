# packages/sync

Offline sync engine: outbox, tombstones, push/pull, idempotency, last-write-wins with device tiebreak. Designed early, built when the first product slice needs it.

Single-owner package. Products depend on it; it never imports from
products. Changes are their own PR with all consumers green.
Inherits root `AGENTS.md` and `.agents/rules/`.
