import { PERMISSION_CONCRETE_TOKEN_PATTERN } from "./constants.js"
import {
  CATALOGUE_PROBLEM_CODES,
  catalogueProblemMessageKey,
  type CatalogueProblemCode,
  type CatalogueProblemReason,
} from "./errors.js"

/**
 * Injected catalogue (FIX 1): per-product register-module data. The kernel
 * hardcodes no product resource; virtual entries (e.g. mode/access) are
 * register data too.
 */
export interface PermissionCatalogueEntry {
  resource: string
  actions: readonly string[]
  scopable?: boolean
  /** Governs scopable-id shape when no known-ids set is injected. */
  idPattern?: RegExp
}
export type PermissionCatalogue = readonly PermissionCatalogueEntry[]

export interface CatalogueProblem {
  index: number
  reason: CatalogueProblemReason
  code: CatalogueProblemCode
  messageKey: string
}

/** Catalogue self-validation (NEW): concrete snake tokens, no duplicates, no empty action lists. */
export function validateCatalogue(catalogue: PermissionCatalogue): CatalogueProblem[] {
  const problems: CatalogueProblem[] = []
  const seenResources = new Set<string>()
  const push = (index: number, reason: CatalogueProblemReason) =>
    problems.push({
      index,
      reason,
      code: CATALOGUE_PROBLEM_CODES[reason],
      messageKey: catalogueProblemMessageKey(reason),
    })
  catalogue.forEach((entry, index) => {
    if (!PERMISSION_CONCRETE_TOKEN_PATTERN.test(entry.resource)) push(index, "invalid_token")
    if (seenResources.has(entry.resource)) push(index, "duplicate_resource")
    seenResources.add(entry.resource)
    if (entry.actions.length === 0) push(index, "empty_actions")
    const seenActions = new Set<string>()
    for (const action of entry.actions) {
      if (!PERMISSION_CONCRETE_TOKEN_PATTERN.test(action)) push(index, "invalid_token")
      if (seenActions.has(action)) push(index, "duplicate_action")
      seenActions.add(action)
    }
  })
  return problems
}
