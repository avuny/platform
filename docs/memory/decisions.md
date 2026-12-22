# Decisions index

Index only. Full records live in `docs/decisions/` (numbered)
and the auth divergence log; this file exists so an agent can
find a ruling and its date in one read. A ruling whose source
cannot be found does not count.

## Owner rulings (Khaled)

- 2026-12-21: monorepo shape — workout + erp only, erp is the
  books successor; universal vs product-specific package
  homes. `docs/decisions/D-0001-monorepo-shape.md`.
- 2026-12-21: erp db inherits books `packages/db`; erp/api
  inherits books `apps/server` cleaned of redundancy;
  deviations named and approved first.
- 2026-12-22: reviewer may merge after verifying code against
  documents, exact head, CI green; author never merges own.
- 2026-12-22: migration rules — migrate only code actually
  used in books, unused may be abandoned; universal kebab-case
  filenames (`get-enum.ts`). PR #25, into `30-boundaries.md`.
- 2026-12-22: idle-lane rule — a gate blocks one step, never
  the lane. `.agents/rules/50-lanes.md`, lesson in
  `lessons.md`.
- 2026-12-22: shared-schema pattern — a shared package defines
  its tables once (`@avuny/auth/drizzle`); each product db
  package re-exports into its own database, never redeclares.
  `docs/decisions/D-0006-shared-package-schema.md`,
  `.agents/rules/30-boundaries.md`.

## Auth rulings D-AUTH-05..08 (2026-12-22)

Full text and measurements: auth divergence log (PR #17).

- D-AUTH-05: `WEAK_PASSWORD` 422 on sign-up/change/reset;
  validate password before consuming any proof.
- D-AUTH-06: infrastructure accepts email/phone/username;
  current UI accepts email only.
- D-AUTH-07: OTP re-verify does not re-issue proof.
- D-AUTH-08: suspension revokes sessions; refresh refuses
  suspended identities.
