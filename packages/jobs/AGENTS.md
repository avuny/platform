# packages/jobs

Universal Postgres job queue + transactional outbox (#140 slices 1 + 11B). API: [README.md](README.md).

Single-owner package. Products depend on it; it never imports from
products, reads no env, and carries no provider SDK. The schema lives
once in `./drizzle`; each product db package re-exports it and owns
its migrations. Changes are their own PR with all consumers green.
Inherits root `AGENTS.md` and `.agents/rules/`.
