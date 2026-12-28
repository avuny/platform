# @avuny/erp-contracts

ERP domain shapes and product register seed shared between erp
surfaces. Product-specific: only erp surfaces and erp packages may
import it; workout must never import it. A shape needed by a second
product is promoted to root `packages/contracts` first (see
`.agents/rules/30-boundaries.md`).

Entitlements register seed (#149, migrated from books `a5915c8f`):
`erpModuleRegistry`, feature/limit catalog, opt-in features,
document-quota types and `ERP_FINITE_ONLY_LIMIT_KEYS`, injected into
the `@avuny/entitlements` kernel. System plans/prices and module
display labels are later seed slices; no schema here.

Erp-core contract prep (#53): `src/party.ts`, `src/unit.ts`,
`src/item-category.ts`, `src/item.ts`, `src/warehouse.ts`,
`src/warehouse-location.ts`, `src/payment-term.ts` and `src/tax.ts`
(tax code + rate contracts prep, #311; bounded scope in that issue)
carry constants,
types, i18n-key error codes and pure invariants measured from books
contracts, with characterisation tests beside each. Prep only:
no schema runtime, schema, migration, api or host claim; the full
slice stays gated on #36 landing + the admin ruling.
