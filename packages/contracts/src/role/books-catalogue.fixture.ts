import type { PermissionCatalogue } from "./catalogue.js"

/**
 * Representative measured books slice (incl. virtual mode/access as register
 * data), test-only, not exported from the barrel.
 */
export const BOOKS_CATALOGUE_FIXTURE: PermissionCatalogue = [
  { resource: "organization_user", actions: ["create", "read", "update"] },
  { resource: "role", actions: ["create", "read", "update"] },
  { resource: "mode", actions: ["access"], scopable: true },
]
