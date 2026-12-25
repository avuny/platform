# @avuny/mobile-ui

Mobile mirror of `@avuny/web-ui`: same component names, props,
folders and layers, only markup differs — Uniwind + React Native
Reusables (Uniwind variant), component source owned and refactored
in this repo, not a black-box runtime dependency (issue #35).
Role names only, no values; per-app values in `global.css`.

19 mirrored primitives + RNR-internal `text`/`icon`/
`native-only-animated-view`; see `MIGRATION.md` for the mirror set,
named web-only abandonments and divergences (issue #35).

Blocks layer (issue #69): hosts consume `@avuny/mobile-ui/blocks/*`
(e.g. `blocks/sign-in`, controlled/presentational, copy via props,
callbacks out — mirroring books web `SignInForm`; `blocks/otp`,
issue #83, mirroring books web `OtpField`); primitives stay
private behind the `apps` boundary preset. Screens layer follows
when a host consumes it, not speculatively.

Storybook parity (issue #114): every mirrored primitive is storied
in `packages/web-ui/src/stories/`; manifest states no other story
photographs live in `mobile-parity.stories.tsx` there, with the
manifest's exact EN/AR copy. Web captures only — no native claim;
the native board is issue #65.
