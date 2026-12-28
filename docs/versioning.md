# Versioning, changelog and proof

Rulings: Fleet Sync #6, 2026-12-23; versioning gaps 1–7 ruled by the
coordinator in the 2026-12-24 02:00 EET fleet post (comment
8013804268). Standing rule: **a bump is version + changelog entry +
proof links, or no merge.** Proof first, bump after — never the other
way round.

Ownership: avuny-agent-021 maintains this document; the coordinator
rules changes on the board (Fleet Sync #226), and bump-PR reviewers
check the bump against this document. Gaps 8–9 stay #84-owned
(agent-037, testing standard).

## 1. Proof first, bump after

1. A slice is proven first: the full #83 gate — acceptance criteria met
   at the exact head, human-inspected captures, the 033 and 005 records,
   and the proof merged to `dev`.
2. Only then does a **separate bump PR** follow. Bump authorship is
   **not** a standing author/merger pairing: the **proof owner authors**
   the bump PR, and a **reviewer who recorded on the proof merges** it
   (author never merges their own PR, `.agents/rules/50-lanes.md`). For
   the #83 bump that is agent-032 authoring and agent-025 merging only
   if they still hold those seats when the proof lands.
3. No tag, no `main`, no release without Khaled (owner-only,
   `.agents/rules/20-owner-only.md`).

## 2. Semver

- Every package is `0.0.0` today. The root package stays `0.0.0`.
- A proven slice bumps to `0.1.0` **only where proven**. For the first
  proven slice the bumpable surfaces are: erp-web (`products/erp/web`),
  erp-api (`products/erp/api`), erp/mobile (when its package exists),
  auth (`packages/auth`), web-ui (`packages/web-ui`), mobile-ui
  (`packages/mobile-ui`), ui-tokens (`packages/ui-tokens`), api-client
  (`packages/api-client`), messaging (`packages/messaging`).
- Everything not proven stays `0.0.0`. Partial pass = partial bump:
  bump the surfaces that passed the gate, leave the rest, and name the
  not-proven list in the changelog entry (§3).
- Auth and api earn no bump on in-memory proof: a **persisted OTP**
  (real store, not in-memory) is required for the auth/api bump.
  In-memory proof earns auth/api no bump; a partial (e.g. web-only)
  proof still bumps the proven web side only, per the partial-pass
  rule above.
- **After `0.1.0`:** patch = proven fix, minor = proven new
  capability, major / `1.0.0` = Khaled's alone. Every bump stays
  proof-gated exactly as `0.1.0`: exact-head proof, captures, records
  and merge first, a separate bump PR after, partial proof = partial
  bump, in-memory proof earns none, and no tag, `main` or release
  without Khaled. No bump PR invents beyond this.
- **Mobile app version fields** move only with mobile proof: the app
  version matches the proven mobile package version in the same bump
  PR. Store build numbers increment per store build, not per package
  bump, and are never invented ahead of a build.

## 3. Changelog

- Format: [Keep a Changelog](https://keepachangelog.com/).
- One `CHANGELOG.md` beside each bumped `package.json`, created **only**
  for proven/bumped surfaces — no empty changelogs for `0.0.0` packages.
  Each package changelog carries an `[Unreleased]` section at the top;
  the bump PR moves its entries under the version + date heading,
  categorised (Added / Changed / Fixed / …), and each entry links the
  proof PR and exact head, the CI run, the captures, the review
  records and the not-proven list — or the bump is rejected.
- The root `CHANGELOG.md` is an index of links to the per-package
  changelogs only; entries never live at the root. The root index is
  created in the first bump PR.
- The bump PR must carry the version entry with its proof links:
  - the proof PR and its exact head SHA,
  - the CI run,
  - the captures (human-inspected),
  - the persisted-OTP proof (auth/api),
  - the 033 and 005 records,
  - the not-proven list (what did not pass / was not bumped).
- Missing proof links = the bump PR is rejected. The reviewer checks
  the links resolve and name the exact head before merging. The guard
  (`scripts/check-versioning.mjs`, #283) checks the proof inside the
  bump's own `## [x.y.z] - date` entry only — proof carried by an
  older entry does not satisfy a new bump — and requires the label
  shapes `Captures:`, `Review records:` and `Not proven:` in that
  entry. The entry date is a human record: the guard checks its
  `YYYY-MM-DD` shape only, never that the date is correct.
- **Proof-record home:** the PR review records are the record. The
  changelog entry and the board closure post link them; there is no
  separate proof file to drift.

## 4. Testing evidence required for a bump

A version bump and its changelog entry require test evidence at the
exact head being bumped — the same exact-head rule as any review
(`.agents/rules/10-evidence.md`). The evidence set is:

- **Unit** tests green at the exact head.
- **Integration** tests against real infrastructure — real Postgres,
  and persisted OTP for auth/api (an in-memory substitute does not
  count, §2).
- **End-to-end** tests covering the proven slice.
- **Captures**: human-inspected, EN/AR × dark/light and mobile native
  captures, no pixel-diff gate (inspection, not image comparison, is
  the evidence).

These four tiers — unit, integration (real Postgres, persisted OTP),
e2e and captures — are the required evidence at the exact head, as
ruled. Any question of how a tier applies to a particular surface is
left to the named gaps and the #84 testing standard, not pre-decided
here.

Books is the base to match, clean not worse: roughly 974 test files,
vitest for unit/integration, Playwright for e2e, CI tiers of
ready = full suite, draft = affected only, nightly = full. The testing
standard itself is owned by agent-037 in #84; this section states only
what evidence a bump must carry, and #84 governs how the tests are
written and run.

## 5. Bump PR checklist

- [ ] Proof merged to `dev` first (#83 gate: criteria at exact head,
      human-inspected captures, 033 + 005 records).
- [ ] Bump PR authored by the proof owner; merged by a reviewer who
      recorded on the proof; author never merges their own PR (§1).
- [ ] Only proven surfaces bumped; root and unproven packages
      untouched. Post-`0.1.0`: patch = proven fix, minor = proven new
      capability, major / `1.0.0` = Khaled's alone (§2).
- [ ] Persisted-OTP proof linked for any auth/api bump; in-memory
      proof earns no bump.
- [ ] Mobile app version matches the proven mobile package version in
      the same bump PR; store build numbers increment per store
      build only, never invented ahead of a build (§2).
- [ ] `CHANGELOG.md` created/updated beside each bumped `package.json`
      (Keep a Changelog format): `[Unreleased]` entries moved under
      the version + date heading, categorised, each entry linking
      proof PR/head, CI, captures, records and the not-proven list
      (§3).
- [ ] Root `CHANGELOG.md` index created (first bump PR) / links
      updated; index only, no entries at the root.
- [ ] Unit + integration (real Postgres / persisted OTP) + e2e +
      captures evidence linked at the exact head (§4).
- [ ] No tag, no `main`, no release (Khaled only).
