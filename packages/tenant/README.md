# @avuny/tenant

Reusable SaaS tenant base for every Avuny product:
organization/tenant, membership, invitation, ownership
transfer, organization-scoped users, optional branches,
mandatory Row Level Security, and role-based permissions
evaluated over a product-owned module/permission registry. Logic lives here
once; data (modules, actions, system roles, limits) is
declared per product and configured from its admin app.

**Docs-only, Gate G0 not approved.** Owner decision 8
(`khni`, https://github.com/avuny/platform/issues/420#issuecomment-8253385924)
approves only the one-`@avuny/tenant` package boundary
(separate internal domains/exports), the D-0007
amendment and reconciling #56/#57. SPEC §14.2–§14.15
stay unresolved. No production code until the complete
Gate G0 SPEC is reviewed and approved — this package is
the template for all reusable SaaS packages, modelled
on `@avuny/auth`.

- `docs/SPEC.md` — normative specification, TN-xxx-n ids
- `docs/IMPLEMENTATION-PLAN.md` — books evidence map, slices
- `docs/PROGRESS.md` — checkbox tracker with evidence rule
