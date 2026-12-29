# products/erp/mobile

Inherits root `AGENTS.md`, `surfaces/mobile/AGENTS.md`, and
`products/erp/AGENTS.md`. Add only erp-mobile specifics here;
exceptions state the general rule and the reason.

Base host shell (issue #36): Expo Router thin routes, EN/AR RTL,
dark/light theme roles via Uniwind `global.css`, email-only auth
shell. No domain screens yet.

- Exception to surfaces/mobile offline-first: erp mobile is
  online-first for the base host (frontend-standards §3.12, same
  stance as erp/web); an offline slice is a later, named decision.
  No SQLite/SQLCipher/PowerSync in this host (books offline store
  dropped in the #36 analysis, usage evidence there).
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
  no primitive imports, no `@avuny/ui` stub imports. Sign-up /
  forgot-password callbacks surface `auth.notConfigured` until
  those routes land (named interim, no fake navigation).
- Tokens in expo-secure-store only (`src/lib/session.ts`), never
  SQLite/AsyncStorage.
