# D-0017 — Maestro mobile capture

- **Question:** adopt Maestro as the standard mobile UI
  capture tool for Avuny mobile applications, with a
  shared capture harness at the proposed root-level
  package location and the two proposed GitHub Actions
  workflow files to run and validate captures?
- **Options:** (a) approve Maestro within the scope and
  conditions below, amending D-0017 from PROPOSED to
  approved; (b) leave D-0017 PROPOSED, with no standard
  capture tool or shared harness authorised. Option (a)
  was ruled: one reusable mobile capture system across
  Avuny products rather than separate capture
  infrastructure per application.
- **Ruling:** approved with scope and conditions.
  Maestro is the standard mobile UI capture tool; the
  shared harness lives at the proposed root-level
  package location; the two proposed GitHub Actions
  workflow files run and validate captures. Capture
  must support English and Arabic, light and dark
  themes, LTR and RTL layouts, consistent artifact
  naming and storage, reliable execution and artifact
  validation, and fresh captures after relevant UI
  changes; current-head capture artifacts are opened
  and visually inspected before counting as accepted
  evidence. Limitations: Maestro is not the exclusive
  testing framework for all mobile behaviour; issue
  #332 must resolve the dark-mode email/password
  placeholder readability defect before that visual
  requirement can pass; Android evidence is not proof
  of iOS compatibility; live API sign-in, physical-
  device SecureStore durability and refresh-token
  lifecycle remain unproven until separately tested.
  This ruling is not merge approval for any PR: fresh
  exact-head gate, independent reviews and non-author
  merge/press are still required.
- **Ruler:** Khaled (owner), own account `khni`.
- **Date:** 2026-12-31 14:01 EET, owner decisions
  comment https://github.com/avuny/platform/issues/420#issuecomment-8253385924
  decision 1 (register scope: decision 5A of the same
  comment).
- **Status:** accepted.
- **Expiry / review trigger:** review when the #179
  capture harness lands and when #332 is resolved;
  earlier if capture scope, harness location or
  workflow shape changes.
- **Supersedes:** none. Amends the earlier PROPOSED
  decision-17 queue entry (unruled until 2026-12-31;
  provenance in `docs/memory/decision-17-citation-pack.md`).

Source: owner decision 1 in `khni` comment 8253385924
on issue #420. This record links the ruling; it does
not restate rules whose home is elsewhere.
