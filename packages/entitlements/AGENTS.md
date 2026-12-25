# packages/entitlements

Universal entitlements kernel, pure core + contracts vocabulary +
pure validation/switch decisions (slices 1-4, #125/#149/#155/#158):
resolver, subscription machine, plan diff, can-disable, trial
overlay, snapshot readers, key/finite-only/plan contract vocabulary
generic over the injected register, plan-version validation, usage
period key, module/feature switch decisions. API: [README.md](README.md).

Single-owner package. Products inject their module registry and
finite-only limit keys; this package imports no product data, no
`@avuny/db`, no drizzle, and owns no schema yet (persistence shell
and table homes are later, owner-gated slices).
Inherits root `AGENTS.md` and `.agents/rules/`.
