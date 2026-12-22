# D-0004 Auth contracts: ./contracts subpath, not a separate package

Status: accepted (Khaled, 2026-12-22 07:44 EET; proposed by
avuny-agent-013 in S1, PR #26).

- `@avuny/auth` exposes client-safe contracts (zod schemas, types,
  error codes, stable i18n message keys) as the `./contracts` subpath
  export. There is no separate `@avuny/auth-contracts` package.
- Why: in this monorepo a frontend importing
  `@avuny/auth/contracts` tree-shakes to contract code only; a
  separate package would add versioning/build/sync cost for zero
  current consumers outside erp. The cost accepted: the package is
  one dependency unit, so the boundary is enforced by lint, not
  packaging.
- Guard: `packages/lint-config` restricts
  `packages/auth/src/contracts.ts` (and `errors.ts`, its only
  local dependency) to importing zod (`@avuny/zod`/`zod`) and
  `./errors.js` — never core, crypto, drizzle, hono, ports, or
  any server code. Probe:
  `packages/auth/src/contracts-purity.test.ts` lints synthetic
  violations through the real root config and must fail them.
- Extraction trigger: if a consumer ever needs contracts without
  the server package (e.g. workout mobile shipping constraints, a
  published package), extracting `@avuny/auth-contracts` then is
  a mechanical move, earned by that real second need — not
  designed up front.

- Amendment (Khaled, 2026-12-22 07:45 EET): the en/ar
  `authErrorMessages` catalogue first shipped inside contracts was
  the wrong home and is removed. Contracts carry codes + stable
  message keys (`auth:errors.<CODE>`) only; `@avuny/i18n` owns
  locale resolution and the product api intl layer owns en/ar
  catalogues (books pattern). Rule home:
  `.agents/rules/30-boundaries.md` (i18n section). Lesson entry
  for `docs/memory/lessons.md` lands with PR #27, which creates
  that tree — not duplicated here to avoid clobbering it.
