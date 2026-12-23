// Role-gated admin access decision (issue #39, Khaled ruling
// 2026-12-22: erp/admin is a role-gated area inside erp/web, not a
// separate app). Pure and headless: the route glue calls this from
// TanStack Router beforeLoad at integration; the feature itself
// never navigates (frontend-standards: thin routes, headless
// features).
//
// Named gap: @avuny/auth/contracts carries no permission/ability
// surface yet (verified on dev: sign-in/refresh/session/error
// schemas only), so permission keys are consumed here as opaque
// strings supplied by the session/contracts layer when it lands.
// No permission names or API types are invented in this prep.
export const adminMessageKeys = {
  accessDenied: "admin.accessDenied",
} as const;

export type AdminAccessDecision =
  | { allow: true }
  | { allow: false; messageKey: typeof adminMessageKeys.accessDenied };

export const resolveAdminAccess = (
  grantedPermissionKeys: readonly string[] | undefined,
  requiredPermissionKey: string,
): AdminAccessDecision =>
  grantedPermissionKeys?.includes(requiredPermissionKey)
    ? { allow: true }
    : { allow: false, messageKey: adminMessageKeys.accessDenied };
