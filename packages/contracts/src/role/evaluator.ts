import { PERMISSION_WILDCARD } from "./constants.js"
import { parsePermissionKey } from "./permission-key.js"
import type { PermissionStatementInput } from "./validator.js"

/**
 * Pure RBAC evaluator (books `contracts/role/rbac.ts`, TAKE verbatim per the
 * #57 prep spec): deny beats allow at any specificity, no match = deny, and
 * an empty statement set denies everything. No schema, no catalogue, no
 * tenancy import — statements in, boolean out.
 */
export interface PermissionCheck {
  resource: string
  action: string
  /**
   * Absent = collection check: only a `*` resourceId statement satisfies it.
   * Present = record check: a `*` statement or that exact record matches.
   */
  resourceId?: string
}

function statementMatches(statement: PermissionStatementInput, check: PermissionCheck): boolean {
  if (statement.resource !== PERMISSION_WILDCARD && statement.resource !== check.resource)
    return false
  if (statement.action !== PERMISSION_WILDCARD && statement.action !== check.action) return false
  const resourceId = statement.resourceId ?? PERMISSION_WILDCARD
  if (check.resourceId === undefined) return resourceId === PERMISSION_WILDCARD
  return resourceId === PERMISSION_WILDCARD || resourceId === check.resourceId
}

/**
 * Evaluate a statement set against one check. A matching deny wins over any
 * matching allow, however specific the allow or general the deny; with no
 * matching allow the result is deny (including the empty set).
 */
export function evaluatePermission(
  statements: readonly PermissionStatementInput[],
  check: PermissionCheck
): boolean {
  let allowed = false
  for (const statement of statements) {
    if (!statementMatches(statement, check)) continue
    if (statement.effect === "deny") return false
    allowed = true
  }
  return allowed
}

/**
 * Evaluate by permission key ("<action>:<resource>", books grammar).
 * Malformed keys throw via parsePermissionKey — never a silent deny.
 */
export function evaluatePermissionKey(
  statements: readonly PermissionStatementInput[],
  key: string,
  resourceId?: string
): boolean {
  const { action, resource } = parsePermissionKey(key)
  return evaluatePermission(statements, { resource, action, resourceId })
}
