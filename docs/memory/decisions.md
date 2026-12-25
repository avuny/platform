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
- Numbered records D-0002 (zod locale ownership), D-0003
  (package exports), D-0004 (auth contracts subpath), D-0005
  (analyse books, don't invent), D-0007 (SaaS kernels/seeds),
  D-0008 (test-support home): `docs/decisions/INDEX.md`.
- 2026-12-23/24: versioning/changelog/proof rulings, gaps 1-7
  ruled 2026-12-24 02:00 EET fleet post. `docs/versioning.md`.
- 2026-12-25: decision 1 ruled (Khaled, delta 129) — schema as
  drafted + #132 amendments in the #166 bundle; O1 stays out
  of migration 1 pending Khaled's explicit line. Fleet post
  8068123365 on #6.
- 2026-12-25: production sequencing accepted (Khaled,
  20:28 EET) — settings first, staging parallel to #83,
  generators after proof; 039 assistant reviewer
  (documentation records + sampled re-review, ordinary
  only coordinator-routed). Dated targets/revisit table:
  `docs/decisions/D-0009-production-sequencing-and-reviewer-seat.md`.

## Auth rulings D-AUTH-05..08 (2026-12-22)

Full text and measurements: auth divergence log (PR #17).

- D-AUTH-05: `WEAK_PASSWORD` 422 on sign-up/change/reset;
  validate password before consuming any proof.
- D-AUTH-06: infrastructure accepts email/phone/username;
  current UI accepts email only.
- D-AUTH-07: OTP re-verify does not re-issue proof.
- D-AUTH-08: suspension revokes sessions; refresh refuses
  suspended identities.
