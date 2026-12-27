# @avuny/tenant

Reusable SaaS tenant base for every Avuny product:
organization/tenant, membership, invitation, ownership
transfer, organization-scoped users, optional branches,
mandatory Row Level Security, and role-based permissions
evaluated over a product-owned module/permission registry. Logic lives here
once; data (modules, actions, system roles, limits) is
declared per product and configured from its admin app.

**Docs-only.** §14 decisions ruled by Khaled 2026-12-27
(one package, RLS MUST, branches optional, geo separate
package; sole open item system-role admin overrides).
No code until Khaled approves `docs/SPEC.md` (Gate G0) —
he judges and verifies the structure first,
because this package is the template for all reusable SaaS
packages, modelled on `@avuny/auth`.

- `docs/SPEC.md` — normative specification, TN-xxx-n ids
- `docs/IMPLEMENTATION-PLAN.md` — books evidence map, slices
- `docs/PROGRESS.md` — checkbox tracker with evidence rule
