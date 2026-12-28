import { PERMISSION_WILDCARD } from "./constants.js"
import { parsePermissionKey } from "./permission-key.js"
import type { PermissionStatementInput } from "./validator.js"

/**
 * Pure RBAC evaluator (books `contracts/role/rbac.ts`, TAKE verbatim per the
 * #57 prep spec): deny beats allow at any specificity, no match = deny, and
 * an empty statement set denies everything. No schema, no catalogue, no
 * tenancy import — statements in, boolean out.
 *
 * Gate cure (PR #284, comment 8144644309), named divergences from a verbatim
 * take, all fail-closed: an unrecognised `effect` value denies instead of
 * allowing, and an empty-string resourceId never matches as a record id
 * (statement side) / is a collection check (check side).
 */

/**
 * Evaluator input: `effect` narrowed to the two values the zod schema
 * (`PermissionEffectSchema`) admits, so a hand-built statement with any
 * other effect is a compile error here, not a silent allow. The runtime
 * branch below still fails closed for values that bypass the type.
 */
export type PermissionEvaluatorStatement = PermissionStatementInput & {
  effect?: "allow" | "deny"
}

export interface PermissionCheck {
  resource: string
  action: string
  /**
   * Absent = collection check: only a `*` resourceId statement satisfies it.
   * Present = record check: a `*` statement or that exact record matches.
   */
  resourceId?: string
}

function statementMatches(statement: PermissionEvaluatorStatement, check: PermissionCheck): boolean {
  if (statement.resource !== PERMISSION_WILDCARD && statement.resource !== check.resource)
    return false
  if (statement.action !== PERMISSION_WILDCARD && statement.action !== check.action) return false
  // Empty-string ids are not record ids: a statement scoped to "" matches
  // nothing, and a check scoped to "" is a collection check.
  if (statement.resourceId === "") return false
  const resourceId = statement.resourceId ?? PERMISSION_WILDCARD
  if (check.resourceId === undefined || check.resourceId === "")
    return resourceId === PERMISSION_WILDCARD
  return resourceId === PERMISSION_WILDCARD || resourceId === check.resourceId
}

/**
 * Evaluate a statement set against one check. A matching deny wins over any
 * matching allow, however specific the allow or general the deny; with no
 * matching allow the result is deny (including the empty set).
 */
export function evaluatePermission(
  statements: readonly PermissionEvaluatorStatement[],
  check: PermissionCheck
): boolean {
  let allowed = false
  for (const statement of statements) {
    if (!statementMatches(statement, check)) continue
    if (statement.effect === "deny") return false
    if (statement.effect === "allow" || statement.effect === undefined) {
      allowed = true
      continue
    }
    // Unrecognised effect ("DENY", a typo, a hand-built object that never
    // went through the schema): fail closed, never allow.
    return false
  }
  return allowed
}

/**
 * Evaluate by permission key ("<action>:<resource>", books grammar).
 * Malformed keys throw via parsePermissionKey — never a silent deny.
 */
export function evaluatePermissionKey(
  statements: readonly PermissionEvaluatorStatement[],
  key: string,
  resourceId?: string
): boolean {
  const { action, resource } = parsePermissionKey(key)
  return evaluatePermission(statements, { resource, action, resourceId })
}
