# packages/entitlements

Universal entitlements kernel, pure core + contracts vocabulary
(slices 1-2, #125/#149): resolver, subscription machine, plan diff,
can-disable, trial overlay, snapshot readers, key/finite-only/
plan contract vocabulary generic over the injected register. API: [README.md](README.md).

Single-owner package. Products inject their module registry and
finite-only limit keys; this package imports no product data, no
`@avuny/db`, no drizzle, and owns no schema yet (persistence shell
and table homes are later, owner-gated slices).
Inherits root `AGENTS.md` and `.agents/rules/`.
