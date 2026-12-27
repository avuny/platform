import { z } from "@avuny/zod"
import {
  PERMISSION_EFFECTS,
  PERMISSION_RESOURCE_ID_MAX_LENGTH,
  PERMISSION_TOKEN_PATTERN,
  PERMISSION_WILDCARD,
  ROLE_MAX_STATEMENTS,
} from "./constants.js"

export const PermissionEffectSchema = z.enum(PERMISSION_EFFECTS)
const PermissionTokenSchema = z.string().regex(PERMISSION_TOKEN_PATTERN)

export const PermissionStatementSchema = z.object({
  effect: PermissionEffectSchema.default("allow"),
  resource: PermissionTokenSchema,
  action: PermissionTokenSchema,
  resourceId: z
    .string()
    .trim()
    .min(1)
    .max(PERMISSION_RESOURCE_ID_MAX_LENGTH)
    .default(PERMISSION_WILDCARD),
})
export type PermissionStatementDto = z.infer<typeof PermissionStatementSchema>

/** Max-200 lives here (named proposed-only constant), never in the validator. */
export const PermissionStatementListSchema = z
  .array(PermissionStatementSchema)
  .min(1)
  .max(ROLE_MAX_STATEMENTS)
