# surfaces/mobile

Mobile surface (all products): offline stance stated per product
(workout offline-first, nothing waits on network; erp online-first),
touch targets >= 44x44, permissions asked in context. Uniwind with
per-app `global.css` as token source (decided; never NativeWind).

Inherits root `AGENTS.md` and `.agents/rules/` (frontend:
`.agents/rules/70-frontend.md`; decisions:
`docs/frontend-standards.md`). Product layers add specifics;
exceptions state the general rule and reason.

## Thin host

A product mobile app holds only: Expo Router routes, root providers,
adapter implementations (token storage in secure storage, social
sign-in, file picker, share, OTP channels), env (`.env.example` in
the same change; public env vars never hold secrets), and a screen
only that app has. Shared code receives adapters by interface,
never branches on platform.

## Routing and bootstrap

Routes are glue: params -> navigation callbacks -> one page, same
view models as web. Provider order: query client -> i18n -> theme
-> adapters -> router. `intl-pluralrules` loads before i18n (Hermes
lacks `Intl.PluralRules`; Arabic plurals need it). Direction switch
via `I18nManager.forceRTL` + reload; root carries `SafeAreaProvider`
and the portal host for dialogs/selects/sheets. Body-token auth,
secure storage, platform header. Arabic checked on a real device,
RTL logical utilities only, directional icons flipped.
Read before building: headless-features skill (`.agents/skills/headless-features/SKILL.md`), patterns `docs/patterns/ui-layers.md`/`shared-hooks.md`/`async-combobox.md`/`frontend-migration.md`.
