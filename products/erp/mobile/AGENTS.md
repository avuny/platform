# products/erp/mobile

Inherits root `AGENTS.md`, `surfaces/mobile/AGENTS.md`, and
`products/erp/AGENTS.md`. Add only erp-mobile specifics here;
exceptions state the general rule and the reason.

Base host shell (issue #36): Expo Router thin routes, EN/AR RTL,
dark/light theme roles via Uniwind `global.css`, email-only auth
shell. No domain screens yet.

- Offline stance (per-product, surfaces/mobile): erp mobile is
  online-first for the base host (frontend-standards §3.12, same
  stance as erp/web). PROVISIONAL: no direct khni ruling on the
  permanent online-first scope / offline-store exclusion is on
  record yet (gate F5, PR #179) — agent-authored "approved"
  summaries are not owner approval, and this stance must not be
  cited as owner-approved until a khni decision lands. An offline
  slice is a later, named decision. No SQLite/SQLCipher/PowerSync
  in this host (books offline store dropped in the #36 analysis,
  usage evidence there; books `apps/mobile` is scaffold-only /
  untested per its own AGENTS file, so it proves no working
  offline behaviour to inherit).
- Stack is Books-aligned, not Books-proven: Expo ~54 / RN 0.81 /
  expo-router ~6 / Uniwind ^1.5 + Tailwind v4, the same family as
  books `apps/mobile`, whose own AGENTS file calls that app
  "scaffold only, untested". The platform pins differ from books'
  ranges (i18next/react-i18next, TypeScript, ESLint, Vitest) because
  this host is built on current platform versions, and exact-head CI
  is what proves them - not books' behaviour. Thin routes, features never
  navigate, only `*-api.ts` imports a generated client.
- Theme values live only in `global.css` (role values re-derived
  from erp/web roles); code uses role classes. Brand values,
  digit policy, Arabic font bundling, bundle id/scheme are open
  Khaled items: named defaults, never invented per screen.
- Auth adapter (`src/features/auth-module/auth-api.ts`) is the
  one importer of the Orval-generated client (`src/api/`, from
  `orval.config.ts` + committed erp/api snapshot; root
  `pnpm codegen` drift covers web + mobile). Api origin is
  `EXPO_PUBLIC_API_ORIGIN` (`.env.example`); unset reports
  `auth.notConfigured`, no production URL in repo. Sign-in renders
  `@avuny/mobile-ui/blocks/sign-in` (blocks layer only, copy via
  props, callbacks out; `global.css` `@source` narrows to the
  consumed block + primitives); no host-local reusable components,
  no primitive imports, no `@avuny/ui` stub imports. Sign-up
  (#83) renders `@avuny/mobile-ui/blocks/sign-up` the same way:
  `sign-up-screen.tsx` + `sign-up-flow.ts` own step state
  (email -> code -> password) against the auth-api OTP adapter,
  challenge/proof in screen memory only. Forgot-password still
  surfaces `auth.notConfigured` until that route lands (named
  interim, no fake navigation).
- Tokens in expo-secure-store only (`src/lib/session.ts`), never
  SQLite/AsyncStorage.
- Host-local i18n resources (`src/i18n/resources.ts`): shell copy
  only (sign-in/shell strings this host renders), EN/AR leaf-key
  parity tested. This is the D-0004 split — contracts carry keys,
  the surface owns its copy (erp/web has the same pattern) — not a
  locale/catalogue layer for shared features: feature copy moves
  to the product i18n home when a second consumer needs it, and
  no domain namespaces land here.
