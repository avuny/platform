/**
 * Stable codes + message keys only (FIX 2, issue #163). No prose in contracts;
 * translations live in i18n/intl. Shipped codes/keys are immutable.
 */
export const STATEMENT_PROBLEM_REASONS = [
  "unknown_resource",
  "unknown_action",
  "resource_id_not_allowed",
  "unknown_resource_id",
] as const
export type StatementProblemReason = (typeof STATEMENT_PROBLEM_REASONS)[number]

export const STATEMENT_PROBLEM_CODES = {
  unknown_resource: "UNKNOWN_RESOURCE",
  unknown_action: "UNKNOWN_ACTION",
  resource_id_not_allowed: "RESOURCE_ID_NOT_ALLOWED",
  unknown_resource_id: "UNKNOWN_RESOURCE_ID",
} as const satisfies Record<StatementProblemReason, string>
export type StatementProblemCode =
  (typeof STATEMENT_PROBLEM_CODES)[StatementProblemReason]

export const statementProblemMessageKey = (reason: StatementProblemReason) =>
  `rbac:errors.${STATEMENT_PROBLEM_CODES[reason]}` as const

export const CATALOGUE_PROBLEM_REASONS = [
  "duplicate_resource",
  "duplicate_action",
  "empty_actions",
  "invalid_token",
] as const
export type CatalogueProblemReason = (typeof CATALOGUE_PROBLEM_REASONS)[number]

export const CATALOGUE_PROBLEM_CODES = {
  duplicate_resource: "CATALOGUE_DUPLICATE_RESOURCE",
  duplicate_action: "CATALOGUE_DUPLICATE_ACTION",
  empty_actions: "CATALOGUE_EMPTY_ACTIONS",
  invalid_token: "CATALOGUE_INVALID_TOKEN",
} as const satisfies Record<CatalogueProblemReason, string>
export type CatalogueProblemCode =
  (typeof CATALOGUE_PROBLEM_CODES)[CatalogueProblemReason]

export const catalogueProblemMessageKey = (reason: CatalogueProblemReason) =>
  `rbac:errors.${CATALOGUE_PROBLEM_CODES[reason]}` as const
