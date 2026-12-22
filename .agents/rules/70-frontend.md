# Frontend architecture

Decision record + books-first audit: `docs/frontend-standards.md`
(PR #33). This rule is the enforceable summary; patterns in
`docs/patterns/`, procedure in `.agents/skills/headless-features/`.

## Shape (refactored from the books frontend pack, 2026-12-22)

- Write code once, in the lowest layer that can hold it. Product
  surfaces (`products/<product>/{web,admin,mobile}`) are thin hosts:
  routes, providers, adapters, env. No business rules, API calls,
  locales, reusable components or raw colours in a host.
- Dependency direction, never back:
  `host -> ui pages/screens/blocks -> features -> api-client -> contracts`.
  UI packages are `packages/web-ui` (`@avuny/web-ui`) and
  `packages/mobile-ui` (`@avuny/mobile-ui`) — Khaled, 2026-12-22
  11:21 EET. Same layer/folder/name/props, only markup differs.
  The existing `packages/ui` stub is renamed/split into these two
  in issue #35's first step; no third ui package, no duplication.
  `packages/ui-tokens` stays the role-name contract/parity. Domain
  blocks/screens/pages and feature modules start product-specific
  (`products/<product>/packages/`) and promote only at second real
  need (`.agents/rules/30-boundaries.md`).
- UI layers, never import upward: `components` (primitives, private
  to ui) -> `blocks` (composed, no fetching/state/navigation) ->
  `screens` (props in, callbacks out) -> `pages` (only layer calling
  feature hooks). Hosts never import primitives or primitive libs.
- Features are headless: view models (plain data + callbacks, icon
  ids never elements), only `*-api.ts` talks to the generated client,
  shared code never navigates (callbacks: `onSuccess`, `onBack`,
  `onViewX`), platform differences injected via adapters, never
  `Platform.OS` / `typeof window` branches in shared code.
- One component per concept; variants cover differences. No parallel
  families (`ui/`, `ui/kit/`, `ui/rnr/`). Second use moves code
  down/shared, never copies it.

## Decisions that bind every frontend lane

- Design board before screens: every component/state with exact
  labelled values, runnable as Storybook (web + native), dark/light
  and EN/AR toggles. Tokens as code; raw hex/px/fontSize outside
  theme files fail lint (`.agents/rules/40-theme.md`).
- Adult, professional, shipped-product standard; dark AND light
  first-class (AA both); functional animation only, never delaying
  the core action, reduced-motion respected.
- Two-layer theme: web-ui/mobile-ui roles/components, no values;
  per-app `global.css` values; runtime switching. Uniwind on mobile.
- web-ui is books `packages/ui` migrated used-only and refactored
  to these rules (layers, kebab-case, role tokens, Storybook);
  mobile-ui is the same pattern on Uniwind + React Native
  Reusables primitives (shadcn-style, source copied in and owned,
  never a black-box dependency; NativeWind variants rejected).
- Contracts carry codes + stable message keys only; i18n/intl owns
  translations, en/ar parity tested, no `*_ar` columns, no Arabic
  letter-spacing (D-0004). No hard-coded user text, no English
  defaults: copy arrives via props/view models.
- Hono OpenAPI like books; generated client only, never hand-written
  API types; codegen regenerate-and-diff in CI (D-0005).
- Email-only UI currently; infrastructure accepts email/phone/
  username (D-AUTH-06). Auth contracts subpath purity is lint-held.
- List state lives in the URL on web; route loaders/guards
  (`beforeLoad` + `ensureQueryData`); sorting only where the API can
  sort; form schemas derived from contracts.
- RTL logical utilities only (`ps-`, `pe-`, `ms-`, `me-`,
  `text-start`), directional icons flipped. Permission-hidden UI is
  cosmetic; the server enforces. Absent callback = not allowed;
  business-rule block = `disabled`, never silent hide.
- Proof: exact-head captures en/ar x dark/light, human-inspected
  (no pixel-diff gate until a pinned seed exists, books #1319);
  axe on every journey; bundle budget ratchet.
