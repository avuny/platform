# D-0017 — Native capture driver: Maestro, capture-only

- **Question:** which driver runs the native EN/AR × light/dark captures
  for #179/#36/#83, and how far does its scope reach?
- **Options:** (a) Maestro, capture-only, sign-in scope, seed deferred;
  (b) keep decision 4's rejection of Maestro and build or adopt a
  different driver (cost: the native proof waits on a new harness);
  (c) leave the choice open and hold the native proof (cost: #179/#83
  cannot close, and the fleet keeps re-deciding it per PR).
- **Ruling:** option (a), approved with scope and conditions by the
  owner on #420 (citation below): Maestro is the standard mobile UI
  capture tool for Avuny mobile applications (capture and related
  validation, not the exclusive testing framework for all mobile
  behaviour); the proposed root-level package location for the shared
  mobile capture harness (`packages/mobile-capture`) is authorised as
  a shared infrastructure component, not a place for arbitrary
  application-specific logic; the two proposed GitHub Actions workflow
  files required to run and validate mobile captures are authorised;
  and this record is amended from `PROPOSED` to an approved decision
  reflecting that authorisation. Captures must support English and
  Arabic, light and dark, LTR and RTL, consistent artifact naming and
  storage, reliable execution and artifact validation, and fresh
  captures after relevant UI changes.
- **Ruler:** Khaled, posting as `khni` on the Owner Decisions issue
  #420, comment 8253385924: https://github.com/avuny/platform/issues/420#issuecomment-8253385924
- **Date:** 2026-12-31 14:01 EET (12:01 UTC), the `khni` comment above.
- **Status:** `accepted`. The citation above is the owner's own
  message and timestamp, so this record is no longer `PROPOSED`.
  Approval of direction is not merge approval: a fresh exact-head
  gate, independent reviews, green CI, and a non-author press are
  still required for #179.
- **Limits (from the same ruling):** the current-head capture artifact
  must be opened and visually inspected before it counts as accepted
  evidence; #332 must resolve the dark-mode email/password placeholder
  readability defect before that visual requirement can pass; Android
  evidence is not proof of iOS compatibility; live API sign-in,
  physical-device SecureStore durability, and refresh-token lifecycle
  remain unproven until separately tested.
- **Expiry / review trigger:** at the D-0009 risk-tiering revisit, or
  when a second mobile product adopts the harness and the shared-home
  scope is re-checked against real use.
- **Supersedes:** decision 4's rejection of Maestro, for capture and
  related validation only. It does not supersede any other testing
  rule.

History: this record was first written as `PROPOSED` from coordinator
013's relay (board #226 comment 8163053509, 22:17 EET 28 Dec 2026,
quoting chat words not openable from this repository; Khaled clarified
on 2026-12-29 that root-home and the two capture workflow files were
not approved by that earlier ruling). That history stands; the status
changed only when the owner ruled in his own voice on #420 above.
