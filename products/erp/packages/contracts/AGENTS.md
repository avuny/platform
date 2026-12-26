# products/erp/packages/contracts

ERP domain contracts and product register seed shared by erp
surfaces only. Entitlements register (#149): module registry,
feature/limit catalog, document-quota types and finite-only limit
keys in `src/entitlements-register.ts`, consumed through the
`@avuny/entitlements` kernel vocabulary; catalog/system-plan seed
values are product data (D-0007), never kernel data. Erp-core
prep (#53): party/unit/item-category/item and
warehouse/warehouse-location/payment-term constants, types and
pure invariants in `src/<domain>.ts` with beside-it tests; prep
only, no schema runtime or persistence claim.

Product-specific package. Inherits root `AGENTS.md`, the product
`AGENTS.md`, and `.agents/rules/` (boundaries:
`.agents/rules/30-boundaries.md`). Never import another product's
packages; promotion to root `packages/` is earned at second need.
Read first: `docs/decisions/D-0002-zod-locale-ownership.md`, `docs/decisions/D-0007-saas-kernels-seeds.md`.
