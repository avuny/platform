# packages/auth

Identity, identifiers, passwords, OTP, sessions, social sign-in,
account deletion, identity audit. Plan: `docs/plans/auth-build-plan.md`. Single-owner package; products depend on it, it
never imports from products. Core never imports Drizzle or Hono;
`./drizzle` is the only store implementation, `./hono` only routes (barrel over `src/hono-routes/`, one
`*.route.ts` per endpoint, deps in `route-deps.ts`, #174).
Ports are internal. `./contracts` is client-safe (zod/types/codes/stable message keys only, never translations,
lint-enforced purity, D-0004). Kebab-case filenames. Unit tests here are critical
proof (Khaled); evidence is a run on the exact head.
Route work: `.agents/skills/api-hono-routes/SKILL.md` is the checklist
every `*.route.ts` here is reviewed against.
Inherits root `AGENTS.md` and `.agents/rules/`.
Books-first (D-0005): analyse books auth/otp/users/audit and
their evolution before changing behaviour here; divergences
named + approved only.
