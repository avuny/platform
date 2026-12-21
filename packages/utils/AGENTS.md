# packages/utils

Server-side utility helpers: Result pattern (`ok`/`fail`), response
mapping, HTTP status types, cursor pagination, error mapping, shared
zod schemas. API: [README.md](README.md).

Single-owner package. Products depend on it; it never imports from
products. Domain services return `Result<T, E>` from `@avuny/utils`;
domain logic stays in services/features. Changes are their own PR
with all consumers green. Inherits root `AGENTS.md` and
`.agents/rules/`.
