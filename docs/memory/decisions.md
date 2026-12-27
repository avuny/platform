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
- Decisions 3 (tenancy schema) and 5 (branch protection + 013
  bot identity) are still Khaled's and unruled. Silence is not
  approval.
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
  14:02 EET, coordinator delta 8092460887): `.agents/skills/
  review/SKILL.md` is the sole binding home for the review
  checklist, the invalid-approval rule, the merge gate, the
  external-advisory disposition and the escaped-defect audit;
  rules, roles and `AGENTS.md` carry one-line pointers only.
  Binding text lives there, not here — this is the dated
  index line.
- 2026-12-26: external deep review directed (Khaled, 14:03
  EET, recorded by 011 in 8092488508): trigger the external
  pass when a PR is ready, in parallel with the dual fleet
  records, never as a gate; findings and disposition go on
  the PR at the exact head; a valid P0/P1 is cured before
  merge, a P2 gets a named owner and cure or a Khaled waiver;
  4h then escalate; a new head re-triggers it. Advisory only,
  and it substitutes for nothing. Home: the review skill
  file's external-review section.
- 2026-12-26: sync docs scaffold merged (#180, `fc49769`), docs
  only; sync Gate B stays Khaled's and unruled. The Khaled queue
  lives on #226 and moves every delta; this file never restates
  it (corrected 21:05 EET 26 Dec).
- 2026-12-27: auth S1 (#10) closure evidence is the issue record
  8111399021 (7/8 criteria met on dev `04956c5f`; books run NOT MET).

## Auth rulings D-AUTH-05..08 (2026-12-22)

Full text and measurements: auth divergence log (PR #17).

- D-AUTH-05: `WEAK_PASSWORD` 422 on sign-up/change/reset;
  validate password before consuming any proof.
- D-AUTH-06: infrastructure accepts email/phone/username;
  current UI accepts email only.
- D-AUTH-07: OTP re-verify does not re-issue proof.
- D-AUTH-08: suspension revokes sessions; refresh refuses
  suspended identities.
