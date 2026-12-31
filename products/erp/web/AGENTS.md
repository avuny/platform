# products/erp/web

Inherits root, `surfaces/web/AGENTS.md`,
and `products/erp/AGENTS.md`. Add only erp-web specifics here;
exceptions state the general rule and the reason.

Scaffold shell (issue #31): routing, EN/AR RTL, dark/light theme
roles, email-only auth shell. No domain screens yet.

- Online-first (frontend-standards §3.12): no service worker/PWA,
  no fake offline mode. Form preservation on failure comes with
  the first mutation slice.
- Stack is the books-proven set in `docs/frontend-standards.md` §2;
  improvements §3 are requirements, not options. Thin routes,
  features never navigate, only `*-api.ts` imports a generated
  client (boundary lint day one).
- Theme values live only in `src/global.css`; code uses role
  classes. Brand values, digit policy, and Arabic font bundling
  are open Khaled items (§7): neutral defaults are named in
  `global.css` / `src/lib/language.ts`, never invented per screen.
- Auth adapter (`src/features/auth-module/auth-api.ts`) is the one
  importer of the generated erp/api client (#50 kit merged);
  form wiring is `@avuny/api-client/form`, screens never see the
  generated client. UI markup comes from
  `@avuny/web-ui` blocks only (#35 merged, integrated in #36);
  primitives stay inside web-ui — no host-local reusable
  components, no `@avuny/ui` stub imports. Header/welcome plain
  buttons remain until a legal block covers them (mode/language
  blocks carry hard-coded English copy; named gap for web-ui).
  Sign-up secondary actions use the form button block
  (type=button, outline variant).
- Access token is memory-only (`src/lib/session.ts`). Same-origin
  `/api` proxy in `vite.config.ts`; CSP/cache headers live in
  `public/_headers`, hash-guarded by `src/headers.test.ts`.

**Frontend pack — read before building:** [`.agents/rules/70-frontend.md`](../../../.agents/rules/70-frontend.md), [headless-features skill](../../../.agents/skills/headless-features/SKILL.md), patterns [ui-layers](../../../docs/patterns/ui-layers.md), [shared-hooks](../../../docs/patterns/shared-hooks.md), [async-combobox](../../../docs/patterns/async-combobox.md), [frontend-standards](../../../docs/frontend-standards.md).
