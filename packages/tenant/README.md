# @avuny/tenant

Reusable SaaS tenant base for every Avuny product:
organization/tenant, membership, invitation, ownership
transfer, and role-based permissions evaluated over a
product-owned module/permission registry. Logic lives here
once; data (modules, actions, system roles, limits) is
declared per product and configured from its admin app.

**Docs-only.** No code until Khaled approves `docs/SPEC.md`
(Gate G0) — he judges and verifies the structure first,
because this package is the template for all reusable SaaS
packages, modelled on `@avuny/auth`.

- `docs/SPEC.md` — normative specification, TN-xxx-n ids
- `docs/IMPLEMENTATION-PLAN.md` — books evidence map, slices
- `docs/PROGRESS.md` — checkbox tracker with evidence rule
