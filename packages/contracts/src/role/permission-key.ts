import { PERMISSION_CONCRETE_TOKEN_PATTERN } from "./constants.js"

/**
 * Books grammar (TAKE): "<action>:<resource>", resource kebab-case in the key,
 * snake_case stored. Throws on malformed keys; wildcards are never valid in a key.
 */
export function parsePermissionKey(key: string): { action: string; resource: string } {
  const parts = key.split(":")
  const action = parts[0]
  const resource = parts[1]?.replace(/-/g, "_")
  if (
    parts.length !== 2 ||
    !action ||
    !resource ||
    !PERMISSION_CONCRETE_TOKEN_PATTERN.test(action) ||
    !PERMISSION_CONCRETE_TOKEN_PATTERN.test(resource)
  )
    throw new Error(`Invalid permission key "${key}" (expected "action:resource")`)
  return { action, resource }
}

/** Inverse of parsePermissionKey: stored snake resource -> kebab key form. */
export function formatPermissionKey(action: string, resource: string): string {
  return `${action}:${resource.replace(/_/g, "-")}`
}
