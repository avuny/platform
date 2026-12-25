# packages/entitlements

Universal entitlements kernel, pure core (slice 1, #125): resolver,
subscription machine, plan diff, can-disable, trial overlay, snapshot
readers, kernel vocabulary. API: [README.md](README.md).

Single-owner package. Products inject their module registry and
finite-only limit keys; this package imports no product data, no
`@avuny/db`, no drizzle, and owns no schema yet (persistence shell
and table homes are later, owner-gated slices).
Inherits root `AGENTS.md` and `.agents/rules/`.
