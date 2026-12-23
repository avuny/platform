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
- Stack is the books-proven set: Expo ~54 / RN 0.81 / expo-router
  ~6 / Uniwind ^1.5 + Tailwind v4. Thin routes, features never
  navigate, only `*-api.ts` imports a generated client.
- Theme values live only in `global.css` (role values re-derived
  from erp/web roles); code uses role classes. Brand values,
  digit policy, Arabic font bundling, bundle id/scheme are open
  Khaled items: named defaults, never invented per screen.
- Named stub, swap named: auth adapter
  (`src/features/auth-module/auth-api.ts`) still reports
  not-configured — mobile has no generated client/orval config
  and no api origin config yet (#36 follow-up; web swapped after
  #50 kit). Blocks wait on `@avuny/mobile-ui` #69 — plain RN
  elements until then, no host-local reusable components, no
  `@avuny/ui` stub imports.
- Tokens in expo-secure-store only (`src/lib/session.ts`), never
  SQLite/AsyncStorage.
