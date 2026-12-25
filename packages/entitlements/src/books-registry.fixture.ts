/**
 * Characterisation fixture: the books erp product-module registry
 * (dependsOn/switchable/defaultOn only) at books a5915c8f, so the
 * ported resolver/trial tests exercise the same dependency graph
 * books proves. Product seed data lives here in tests only; the
 * kernel itself imports no product registry (report section 3 FIX).
 */
import type { ModuleRegistry } from "./registry.js"

export const BOOKS_MODULE_KEYS = [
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
  "tax"
] as const

export type BooksModuleKey = (typeof BOOKS_MODULE_KEYS)[number]

export const booksRegistry: ModuleRegistry<BooksModuleKey> = {
  keys: BOOKS_MODULE_KEYS,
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
