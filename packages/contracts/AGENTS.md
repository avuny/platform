# packages/contracts

Zod schemas and generated clients. Pure, no `any`, colocated tests. Surfaces communicate through contracts, never internals.

Single-owner package. Products depend on it; it never imports from
products. Changes are their own PR with all consumers green.
Inherits root `AGENTS.md` and `.agents/rules/`.
Read first: `docs/decisions/D-0002-zod-locale-ownership.md`, `docs/decisions/D-0004-auth-contracts-subpath.md`.
