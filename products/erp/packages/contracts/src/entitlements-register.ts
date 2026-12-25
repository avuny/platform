import {
  createFiniteOnlyLimitKeys,
  type CatalogFeatureDefinition,
  type CatalogLimitDefinition,
  type ModuleRegistry,
} from "@avuny/entitlements"

/**
 * ERP entitlements register seed (D-0007: catalog and module
 * registry are product data; the kernel is generic over this
 * register). Migrated verbatim from avuny/books at a5915c8f:
 * contracts/modules registry facts (dependsOn/switchable/
 * defaultOn), contracts/entitlement/catalog.ts feature/limit
 * catalog + opt-in list, contracts/entitlement/document-quotas.ts.
 * Named exclusions: module catalog labels/showLocked (display seed,
 * later slice), system plans/prices/trial values (later slice),
 * attachment starter limits (attachment lane). No schema here;
 * catalog sync into tables is the persistence slice.
 */

export const ERP_MODULE_KEYS = [
  "core",
  "inventory",
  "inventory_advanced",
  "inventory_costing",
  "purchasing",
  "sales",
  "accounting",
  "assembly",
  "crm",
  "hr_core",
  "hr_attendance",
  "hr_leave",
  "hr_payroll",
  "hr_expenses",
  "hr_recruitment",
  "hr_onboarding",
  "hr_performance",
  "hr_training",
  "hr_self_service",
  "hr_reports",
  "hr_extras",
  "tax",
] as const

export type ErpModuleKey = (typeof ERP_MODULE_KEYS)[number]

export const erpModuleRegistry: ModuleRegistry<ErpModuleKey> = {
  keys: ERP_MODULE_KEYS,
  modules: {
    core: { dependsOn: [], switchable: false, defaultOn: true },
    inventory: { dependsOn: ["core"], switchable: true, defaultOn: true },
    inventory_advanced: { dependsOn: ["inventory"], switchable: true, defaultOn: false },
    inventory_costing: { dependsOn: ["inventory"], switchable: true, defaultOn: false },
    purchasing: { dependsOn: ["inventory"], switchable: true, defaultOn: false },
    sales: { dependsOn: ["inventory"], switchable: true, defaultOn: false },
    accounting: { dependsOn: ["core"], switchable: true, defaultOn: false },
    assembly: { dependsOn: ["inventory_costing"], switchable: true, defaultOn: false },
    crm: { dependsOn: ["core"], switchable: true, defaultOn: true },
    hr_core: { dependsOn: ["core"], switchable: true, defaultOn: true },
    hr_attendance: { dependsOn: ["hr_core"], switchable: true, defaultOn: true },
    hr_leave: { dependsOn: ["hr_core", "hr_attendance"], switchable: true, defaultOn: true },
    hr_payroll: { dependsOn: ["hr_core", "hr_attendance", "hr_leave"], switchable: true, defaultOn: true },
    hr_expenses: { dependsOn: ["hr_core"], switchable: true, defaultOn: true },
    hr_recruitment: { dependsOn: ["hr_core"], switchable: true, defaultOn: true },
    hr_onboarding: { dependsOn: ["hr_core"], switchable: true, defaultOn: true },
    hr_performance: { dependsOn: ["hr_core"], switchable: true, defaultOn: true },
    hr_training: { dependsOn: ["hr_core"], switchable: true, defaultOn: true },
    hr_self_service: { dependsOn: ["hr_core"], switchable: true, defaultOn: true },
    hr_reports: { dependsOn: ["hr_core"], switchable: true, defaultOn: true },
    hr_extras: { dependsOn: ["hr_core"], switchable: true, defaultOn: true },
    tax: { dependsOn: ["core"], switchable: true, defaultOn: true },
  },
}

/**
 * Document quotas (owner direction, WhatsApp 2026-12-02 12:58 and 07:26 Cairo). Every independently
 * created business document type has its own monthly quota key. Types never share a key. The
 * matrix is documented in docs/modules/saas-architecture/DOCUMENT-QUOTAS.md.
 *
 * This list is STARTER data and the vocabulary of the quota keys. Plan limits are data in the admin
 * app: the starter values below are inserted once per plan (see `backfillStarterLimits` in the
 * server) and the admin can change them afterwards. Every type has an explicit value on every
 * system plan. `0` means none can be created. Starter values are never unlimited.
 *
 * `enforced: false` marks a reserved key: the document does not exist yet (quotation, HR), so
 * nothing counts against the key and it is not in the entitlement catalog until the feature ships.
 */
export type DocumentQuotaArea =
  "sales" | "purchasing" | "inventory" | "finance" | "crm" | "hr"

export interface DocumentQuotaType {
  /** Short stable name of the document type, used in the usage ledger. */
  type: string
  /** `limit.<type>s_per_month`. */
  key: string
  label: string
  area: DocumentQuotaArea
  /** False for a reserved key whose document does not exist yet. */
  enforced: boolean
  /** Starter values per system plan. */
  limits: { free: number; pro: number; max: number; legacy: number }
}

/**
 * Starter limits. No plan starts unlimited (owner, 2026-12-02 08:12). Legacy defaults to ten times
 * Max, so existing organizations are not cut off but nothing is unlimited either.
 */
const L = (free: number, pro: number, max: number, legacy = max * 10) => ({
  free,
  pro,
  max,
  legacy,
})

const q = (
  area: DocumentQuotaArea,
  type: string,
  label: string,
  limits: DocumentQuotaType["limits"],
  enforced = true
): DocumentQuotaType => ({
  type,
  key: `limit.${type}s_per_month`,
  label,
  area,
  enforced,
  limits,
})

export const DOCUMENT_QUOTA_TYPES: readonly DocumentQuotaType[] = [
  // Sales
  q("sales", "sales_order", "Sales orders per month", L(50, 1000, 10000)),
  q("sales", "quotation", "Quotations per month", L(50, 1000, 10000), false),
  q("sales", "sales_invoice", "Sales invoices per month", L(50, 1000, 10000)),
  q(
    "sales",
    "sales_credit_note",
    "Sales credit notes per month",
    L(20, 200, 2000)
  ),
  q(
    "sales",
    "sales_delivery",
    "Sales deliveries per month",
    L(50, 1000, 10000)
  ),
  q(
    "sales",
    "customer_payment",
    "Customer payments per month",
    L(100, 2000, 20000)
  ),
  q("sales", "pos_sale", "POS sales per month", L(200, 5000, 50000)),
  // Purchasing
  q(
    "purchasing",
    "purchase_order",
    "Purchase orders per month",
    L(50, 1000, 10000)
  ),
  q(
    "purchasing",
    "purchase_shipment",
    "Purchase shipments per month",
    L(50, 1000, 10000)
  ),
  q(
    "purchasing",
    "purchase_receipt",
    "Purchase receipts per month",
    L(50, 1000, 10000)
  ),
  q("purchasing", "vendor_bill", "Vendor bills per month", L(50, 1000, 10000)),
  q(
    "purchasing",
    "supplier_credit_note",
    "Supplier credit notes per month",
    L(20, 200, 2000)
  ),
  q(
    "purchasing",
    "purchase_return",
    "Purchase returns per month",
    L(20, 200, 2000)
  ),
  q(
    "purchasing",
    "vendor_payment",
    "Vendor payments per month",
    L(100, 2000, 20000)
  ),
  // Inventory
  q(
    "inventory",
    "inventory_adjustment",
    "Inventory adjustments per month",
    L(20, 500, 5000)
  ),
  q(
    "inventory",
    "inventory_transfer",
    "Inventory transfers per month",
    L(0, 500, 5000)
  ),
  q("inventory", "assembly_order", "Assembly orders per month", L(10, 50, 2000)),
  // Finance: manual journals only. Journals generated by posting are internal records.
  q("finance", "manual_journal", "Manual journals per month", L(0, 500, 5000)),
  // CRM: campaigns only. Leads and opportunities have record limits.
  q("crm", "crm_campaign", "CRM campaigns per month", L(0, 20, 200)),
  // Phase-2 email sending volume (D-EMAIL-7): deliverable recipients per
  // month, same plan values as campaigns. Registered in EMAIL-P1-01;
  // counted consumption lands in EMAIL-P3, so nothing counts yet.
  q(
    "crm",
    "crm_campaign_email",
    "CRM campaign emails per month",
    L(0, 20, 200)
  ),
  // HR: reserved, unenforced until each feature ships.
  q(
    "hr",
    "hr_leave_request",
    "Leave requests per month",
    L(0, 500, 5000),
    false
  ),
  q("hr", "hr_payroll_run", "Payroll runs per month", L(0, 12, 120), false),
  q(
    "hr",
    "hr_expense_claim",
    "Expense claims per month",
    L(0, 200, 2000),
    false
  ),
  q("hr", "hr_advance", "Employee advances per month", L(0, 200, 2000), false),
  q("hr", "hr_loan", "Employee loans per month", L(0, 200, 2000), false),
]

export const DOCUMENT_QUOTA_KEYS: readonly string[] = DOCUMENT_QUOTA_TYPES.map(
  (t) => t.key
)

export function documentQuotaType(key: string): DocumentQuotaType | undefined {
  return DOCUMENT_QUOTA_TYPES.find((t) => t.key === key)
}

/** Starter limit rows: one per enforced type and system plan. */
export const STARTER_LIMITS: readonly {
  key: string
  plan: "free" | "pro" | "max" | "legacy"
  value: number
}[] = DOCUMENT_QUOTA_TYPES.filter((t) => t.enforced).flatMap((t) =>
  (["free", "pro", "max", "legacy"] as const).map((plan) => ({
    key: t.key,
    plan,
    value: t.limits[plan],
  }))
)

export const ENTITLEMENT_FEATURE_CATALOG: readonly CatalogFeatureDefinition[] =
  [
    {
      key: "feature.multi_unit",
      label: "Multiple units of measure",
      valueType: "boolean",
      defaultValue: true,
      enforcedBy: "unit-collection",
      sort: 10,
    },
    {
      key: "feature.payment_accounts",
      label: "Cash & bank accounts",
      valueType: "boolean",
      defaultValue: false,
      enforcedBy: "payment-account",
      sort: 20,
    },
    {
      key: "feature.multi_warehouse",
      label: "Multiple warehouses",
      valueType: "boolean",
      defaultValue: false,
      enforcedBy: "warehouse create route",
      sort: 30,
    },
    {
      key: "feature.attachments",
      label: "File attachments",
      valueType: "boolean",
      defaultValue: true,
      enforcedBy: "attachment upload route",
      sort: 40,
    },
    {
      key: "feature.custom_roles",
      label: "Custom roles",
      valueType: "boolean",
      defaultValue: false,
      enforcedBy: "role create and update",
      sort: 50,
    },
  ]

/** Features that start off for an entitled organization until the owner switches them on (needs setup first). */
export const OPT_IN_FEATURES: readonly string[] = [
  "feature.payment_accounts",
  "feature.multi_warehouse",
]
export const ENTITLEMENT_LIMIT_CATALOG: readonly CatalogLimitDefinition[] = [
  {
    key: "limit.users",
    label: "Users",
    unit: "users",
    scope: "organization",
    defaultValue: -1,
    enforcedBy: "organization-user, organization-invitation",
    sort: 10,
  },
  {
    key: "limit.orgs_per_user",
    label: "Organizations per user",
    unit: "organizations",
    scope: "user",
    defaultValue: -1,
    enforcedBy: "organization",
    sort: 20,
  },
  {
    key: "limit.storage_bytes",
    label: "Storage",
    unit: "bytes",
    scope: "organization",
    defaultValue: 0,
    enforcedBy: "attachment upload route (usage counters)",
    sort: 40,
  },
  {
    key: "limit.attachment_max_bytes",
    label: "Largest attachment",
    unit: "bytes",
    scope: "organization",
    defaultValue: 0,
    enforcedBy: "attachment upload route",
    sort: 50,
  },
  ...DOCUMENT_QUOTA_TYPES.filter((t) => t.enforced).map((t, i) => ({
    key: t.key,
    label: t.label,
    unit: "documents",
    scope: "organization",
    defaultValue: 0,
    enforcedBy: "document quota service (ledger, monthly)",
    sort: 100 + i * 10,
  })),
]

/**
 * Limits that can never be unlimited (owner direction, 2026-12-02):
 * storage, the per-file size and every document quota, enforced or
 * reserved. Books contracts/entitlement/finite-limits.ts, with the
 * key set now supplied by this register to the kernel vocabulary.
 */
export const ERP_FINITE_ONLY_LIMIT_KEYS: ReadonlySet<string> =
  createFiniteOnlyLimitKeys([
    "limit.storage_bytes",
    "limit.attachment_max_bytes",
    ...DOCUMENT_QUOTA_TYPES.map((t) => t.key),
  ])

/** Feature/limit keys the resolver accepts (R6); module keys come from the registry. */
export const ERP_KNOWN_ENTITLEMENT_KEYS: ReadonlySet<string> = new Set([
  ...ENTITLEMENT_FEATURE_CATALOG.map((f) => f.key),
  ...ENTITLEMENT_LIMIT_CATALOG.map((l) => l.key),
])
