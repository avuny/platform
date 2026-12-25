# Migration: mobile-ui mirror (issue #35)

Source: React Native Reusables Uniwind registry
(`reactnativereusables.com/r/uniwind/<name>.json`, fetched 2026-12-22),
component source copied in and owned here — not a runtime dependency.
Mirror set = books-used web-ui primitives with an RNR equivalent, same
kebab-case names/folders/layers, only markup differs:

`alert alert-dialog avatar badge button card checkbox dialog
dropdown-menu input label popover select separator skeleton switch
tabs textarea tooltip` (19).

RNR-internal keeps with no web-ui counterpart (registry dependencies of
the mirror set, named): `text`, `icon`, `native-only-animated-view`.

Web-ui primitives with no RNR equivalent — not mirrored, named, not
silently dropped: `calendar combobox command direction field
input-group input-otp kbd native-select sheet sidebar sonner spinner
table`. Hand-port candidates if a mobile consumer proves need
(`spinner`/`sheet` first); until then mobile hosts compose the mirror
set. `input-otp`'s consumer proved need under issue #83 (erp/mobile
sign-up code step) and the need is met at block level, not by
mirroring the primitive: `blocks/otp` (`OtpField`) composes the
mirror set around a single transparent input with display-only slots,
mirroring the books web `OtpField` contract; divergences are named in
the block header. Blocks layer started under issue #69 (sign-in block,
legal host consumption for #36): books mobile sign-in is scaffold
only, so the block mirrors the books web `SignInForm` copy/callback
contract, controlled and presentational; screens mirror when a host
consumes them, not speculatively.

Named divergences from registry source:
- Imports `@/registry/uniwind/...` -> `@avuny/mobile-ui/...`
  (self-reference; tsconfig paths + vitest alias, as web-ui).
- `lib/utils` `cn` re-exported from the `cn` package, mirroring
  web-ui, instead of RNR's clsx + tailwind-merge helper.
- `placeholderClassName` (NativeWind name, still in registry source)
  -> Uniwind's `placeholderTextColorClassName` in `input`/`textarea`;
  `input` now forwards it (registry source destructured and dropped it).
- `native-only-animated-view` props typing: `key` omitted and `as`
  stripped before spread (reanimated `ComponentProps` key/ref types do
  not survive JSX spread on platform TS 5.8 / React 19 types).
- Tooling aligned to platform (TS ~5.8.3, vitest 3.2.3, eslint ^9.28.0),
  as web-ui. RN stack peer ranges from books mobile (react 19.1.0,
  react-native 0.81.5, reanimated ~4.1.1, screens ~4.16.0) except
  uniwind `^1.14.1`: books' `^1.5.0` types predate the current registry
  (`placeholderTextColorClassName` augmentation); platform mobile host
  (#36) is not built yet, so no consumer is broken by the newer range.
- Theme: role names only (`bg-primary`, `text-foreground`, ...), no
  values; host `global.css` owns values (40-theme), Storybook board
  first. No NativeWind variants anywhere (inventory test enforces).

Still owed on #35: Storybook both + captures en/ar x dark/light + AA,
boundary lint presets (PR #34 cure, 013), 033/025 exact-head review.
Author never merges own PR.
