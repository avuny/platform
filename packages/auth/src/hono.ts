// ./hono subpath entry (AGENTS.md, plan 5.1): factories live in
// ./hono-routes/ (issue #174, books module/hono-routes shape
// cleaned); this barrel re-exports them so a composition root
// importing @avuny/auth/hono gets auth + OTP + sign-up routes and
// the package root stays free of Hono.
export {
  createAccountRoutes,
  createAuthRouteDeps,
  createAuthRoutes,
  createOtpRoutes,
  createSignUpRoutes,
  getClientIp,
  getClientPlatform,
  isIpLiteral,
  resolveClientPlatform,
  UNKNOWN_CLIENT_ADDRESS,
  type AuthContextEnv,
  type AuthenticatedUser,
  type AuthRouteDeps,
  type AuthRoutesOptions,
  type OtpRoutesOptions,
  type SignUpRoutesOptions,
} from "./hono-routes/index.js";
export type { SessionTokens } from "./service.js";
