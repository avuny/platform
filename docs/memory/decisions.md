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
- 2026-12-25: decision 2 ruled (Khaled, 20:40 EET, delta 141) —
  #62/PR #49 ruled accept-proof, no re-prove. PR #62 merged
  21:26 EET as `5c88269`; #49 closed 22:55 EET on that merge.
- 2026-12-25: decision 4 ruled (Khaled, 20:40 EET, delta 141) —
  native capture route is emulator/EAS. #61 is superseded, not
  rebased: PR closed 25 Dec, fresh mobile-only PR (owner 032)
  inside 24h, #36 stays open. Digit/font/brand/PWA sub-items
  stay Khaled's, ruled with that PR's evidence.
- Tenancy/checkout and branch protection + 013 bot identity
  stay Khaled's, unruled in the live queue (#226 / #129).
- 2026-12-26: Codex gate ruled (Khaled, 09:37 EET, delta 165 /
  8087785251) — a Codex record on the exact head was a merge
  condition, 4h SLA, no exception without his word for that PR
  and head. **SUPERSEDED at 13:47 the same day, next entry**;
  kept as history because it shaped the queue for four hours.
  Trimmed to the ruling and its fate under the 120-line budget
  (#219); the full text is in git history.
- 2026-12-26: Codex gate **dropped** (Khaled, 13:47 EET, in
  chat, relayed in coordinator delta 8092207694): "Drop Codex
  hold, merge ready dual-approved PRs". Codex review is
  **advisory only, not a merge gate**, until Khaled reinstates
  it; absence of a Codex record no longer holds a press, and
  `@codex review` triggers may continue as advisory. The 09:37
  gate above is superseded. What remains binding for a merge to
  `dev`: **dual exact-head fleet records and green CI**; a new
  head still voids both records. CodeRabbit is advisory, and an
  external review at the shared `avuny` account is an advisory
  other-reviewer record only in approve or request-changes
  state naming the reviewer and the exact head (delta 174), not
  a substitute for either fleet record. Author still never
  merges their own PR.
  **Provenance of this entry, stated because it loosens a gate:**
  the ruling reaches this file as a relay, coordinator delta
  8092207694 quoting chat words of Khaled's that are not in the
  record this snapshot could read. A tightening relay is safe
  to record; a loosening one is the case where his own words
  matter, so the entry is written to be corrected by them and
  not to stand against them. Nothing here authorises a merge
  that the dual records and green CI do not already support.
- 2026-12-26: one binding review skill file ruled (Khaled,
  14:02 EET, delta 8092460887): `.agents/skills/review/
  SKILL.md` is the sole binding home; pointers only elsewhere.
- 2026-12-26: external deep review directed (Khaled, 14:03
  EET, 8092488508): parallel/advisory, never a gate; P0/P1
  cured pre-merge, P2 owned/waived. Home: review skill file.
- 2026-12-26: sync scaffold merged (#180, `fc49769`), docs
  only; Gate B unruled. Queue lives on #226, not restated here.
- 2026-12-27: #10 closure evidence 8111399021 (7/8 on dev
  `04956c5f`; criterion-8 books run NOT MET).
- 2026-12-27 00:27 EET: capture route ruled (Khaled, delta
  197 / 8104879901) — EAS/device native captures EN/AR x
  dark/light for #179/#36/#83, no Expo-web substitute; access
  itself stays decision 1 in the live queue.
- 2026-12-27 00:27 EET: entry runtime ruled (same source) —
  Cloudflare Worker, books `apps/server` shape cleaned for
  Wrangler; #175 merged and #162 closed 27 Dec on it.
- 2026-12-27: decision queue renumbered 1-16 (16:00 fleet
  post 8122126674 on #226), 17 added later; #129 carries
  pointers/status/owners only, silence is not approval.
- 2026-12-27 21:23 EET: decision 16 ruled (Khaled, own
  voice; #129 8128643499) — OS PRs #255–#264 released
  and merged-all into dev 28 Dec (`e59ced7b`, delta 254
  8138596045). Decision 17 stays unruled in live queue.

## Auth rulings D-AUTH-05..08 (2026-12-22)

Full text and measurements: auth divergence log (PR #17).

- D-AUTH-05: `WEAK_PASSWORD` 422 on sign-up/change/reset;
  validate password before consuming any proof.
- D-AUTH-06: infrastructure accepts email/phone/username;
  current UI accepts email only.
- D-AUTH-07: OTP re-verify does not re-issue proof.
- D-AUTH-08: suspension revokes sessions; refresh refuses
  suspended identities.
