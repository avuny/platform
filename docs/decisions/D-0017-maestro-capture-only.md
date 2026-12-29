# D-0017 — Native capture driver: Maestro, capture-only

- **Question:** which driver runs the native EN/AR × light/dark captures
  for #179/#36/#83, and how far does its scope reach?
- **Options:** (a) Maestro, capture-only, sign-in scope, seed deferred;
  (b) keep decision 4's rejection of Maestro and build or adopt a
  different driver (cost: the native proof waits on a new harness);
  (c) leave the choice open and hold the native proof (cost: #179/#83
  cannot close, and the fleet keeps re-deciding it per PR).
- **Ruling (reported, not recorded from the owner):** option (a) —
  Maestro capture-only, sign-in scope, seed deferred; capture route
  stays the EAS/device route ruled 2026-12-27 00:27 EET.
- **Ruler:** Khaled. Reported by coordinator 013 at 22:17 EET on
  2026-12-28, quoting chat words that are **not openable from this
  repository**. No owner message and timestamp exist here to cite.
- **Date:** 2026-12-28 22:16 EET, as reported.
- **Status:** `PROPOSED`. This directory's README is explicit: a record
  claiming owner approval without Khaled's own message and timestamp is
  `PROPOSED`, whatever its header says. This one has no such citation,
  so it binds nothing, authorises nothing, and supersedes nothing. The
  fleet has worked to the relay since 22:17 EET; that is the fleet's
  reading of a relay, not a status this record can grant itself.
- **Expiry / review trigger:** immediately on Khaled's own message being
  cited here; otherwise at the D-0009 risk-tiering revisit.
- **Supersedes:** nothing. Decision 4's rejection of Maestro stands until
  this record moves off `PROPOSED`. The conflict is named in
  `packages/test-support/README.md` (S5) and
  `packages/mobile-capture/README.md`, and those two files now point here
  instead of each describing it separately.

Source: coordinator 013's relay, board #226 comment 8163053509 (22:17 EET
28 Dec 2026), and the same text on PR #319 comment 8163057056. No other
file in this tree is cited: a pointer to a document that is not on `dev`
would dangle at every head that does not carry it.

This record does not approve the `.github/workflows` change in #179, and
it does not approve a root package home for the capture harness — see
`packages/mobile-capture/README.md`.
