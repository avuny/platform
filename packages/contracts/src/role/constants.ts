export const PERMISSION_WILDCARD = "*" as const
export const PERMISSION_CONCRETE_TOKEN_PATTERN = /^[a-z][a-z0-9_]*$/
export const PERMISSION_TOKEN_PATTERN = /^([a-z][a-z0-9_]*|\*)$/
export const PERMISSION_RESOURCE_ID_MAX_LENGTH = 128
/** Proposed-only threshold (issue #163): statement-list schema limit, not validator semantics. */
export const ROLE_MAX_STATEMENTS = 200
/** Books MODE_ID_PATTERN, generalised as the default scopable-id shape fallback. */
export const DEFAULT_RESOURCE_ID_PATTERN = /^[a-z][a-z0-9_-]{0,63}$/
export const PERMISSION_EFFECTS = ["allow", "deny"] as const
