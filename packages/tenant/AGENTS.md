# packages/tenant

Reusable SaaS tenant base: organization/tenant, membership,
invitation, ownership, role-based permissions over a product
module/permission registry. The template for all reusable
SaaS packages; shape follows `packages/auth`.

Docs-only until Gate G0: Khaled approves the complete
`docs/SPEC.md`. Owner decision 8 (`khni`,
https://github.com/avuny/platform/issues/420#issuecomment-8253385924)
approves only the one-package boundary + D-0007
amendment + #56/#57 reconciliation. No production code,
no schema, no routes before complete G0 approval.

Read first:

- `docs/SPEC.md` — normative proposed design, TN-xxx-n
  ids; §14.1 package boundary approved (khni decision 8),
  §14.2–§14.15 unresolved awaiting Gate G0
- `docs/IMPLEMENTATION-PLAN.md` — books COPY/ENHANCE/FIX/
  DELETE/ADD map pinned to books `a5915c8fb`, slices, gates
- `docs/PROGRESS.md` — tracker; evidence rule inside
- `docs/decisions/D-0007-saas-kernels-seeds.md` (repo root)
  — amended: one `@avuny/tenant`, entitlements/billing
  separate, register-module/seed semantics preserved
- `packages/auth` — the shape template: factory service,
  ports, contracts/drizzle/hono/testing exports

Rules that bind here (pointers, not copies):

- Root `AGENTS.md` and `.agents/rules/` — boundaries
  (products → packages, never reverse), evidence, lanes,
  `35-configuration.md` seed vs admin configuration (D-0010).
- D-0003 dist exports; D-0005 books-first, analyse before
  inventing; D-0006 package defines tables + RLS policies,
  product owns migrations; D-0007 registry + seed-sync
  semantics (package split superseded §14.1, amendment in PR #246).
- Proposed, unresolved §14: RLS mandatory (TN-RLS-*),
  branches optional module (TN-BRN-*), geo separate
  package via port only. Do not present as approved.
- Contracts carry codes and message keys, never
  translations. Kebab-case files. No classes, no DI
  container: factories with injected ports, as auth.
- Package reads no env and no secrets; the product
  composition root injects pool, logger, delivery, limits.
- Logic reusable, data per product: never hardcode a
  product module, role, plan, or limit in this package.

Single-owner package. Changes are their own PR with all
consumers green; a kernel table change obliges a migration
in every consumer (D-0006), named in the PR.
