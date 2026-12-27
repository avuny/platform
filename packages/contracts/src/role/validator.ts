import type { PermissionCatalogue } from "./catalogue.js"
import { DEFAULT_RESOURCE_ID_PATTERN, PERMISSION_WILDCARD } from "./constants.js"
import {
  STATEMENT_PROBLEM_CODES,
  statementProblemMessageKey,
  type StatementProblemCode,
  type StatementProblemReason,
} from "./errors.js"

export interface PermissionStatementInput {
  effect?: string
  resource: string
  action: string
  resourceId?: string
}

export interface StatementProblem {
  index: number
  reason: StatementProblemReason
  code: StatementProblemCode
  messageKey: string
}

export interface ValidateStatementsOptions {
  /** Injected known ids per scopable resource; membership alone decides when present. */
  knownResourceIds?: Readonly<Record<string, ReadonlySet<string>>>
}

/**
 * All-problems validator (FIX 3): exactly one reason per statement, first
 * failing check in books order (unknown_resource -> unknown_action ->
 * resource_id_not_allowed -> unknown_resource_id), index order preserved.
 * Duplicates are neither deduped nor flagged. No count limit here.
 */
export function validateStatements(
  catalogue: PermissionCatalogue,
  statements: readonly PermissionStatementInput[],
  options: ValidateStatementsOptions = {}
): StatementProblem[] {
  const byResource = new Map(catalogue.map((e) => [e.resource, e]))
  const allActions = new Set(catalogue.flatMap((e) => [...e.actions]))
  const problems: StatementProblem[] = []
  statements.forEach((s, index) => {
    const fail = (reason: StatementProblemReason) =>
      problems.push({
        index,
        reason,
        code: STATEMENT_PROBLEM_CODES[reason],
        messageKey: statementProblemMessageKey(reason),
      })
    const entry = s.resource === PERMISSION_WILDCARD ? undefined : byResource.get(s.resource)
    if (s.resource !== PERMISSION_WILDCARD && !entry) return fail("unknown_resource")
    if (s.action !== PERMISSION_WILDCARD) {
      const allowed = entry ? entry.actions.includes(s.action) : allActions.has(s.action)
      if (!allowed) return fail("unknown_action")
    }
    const resourceId = s.resourceId ?? PERMISSION_WILDCARD
    if (resourceId === PERMISSION_WILDCARD) return
    if (!entry?.scopable) return fail("resource_id_not_allowed")
    const known = options.knownResourceIds?.[s.resource]
    if (known) {
      if (!known.has(resourceId)) fail("unknown_resource_id")
      return
    }
    const pattern = entry.idPattern ?? DEFAULT_RESOURCE_ID_PATTERN
    if (!pattern.test(resourceId)) fail("unknown_resource_id")
  })
  return problems
}
