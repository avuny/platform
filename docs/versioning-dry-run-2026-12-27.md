# Versioning/changelog enforcement dry-run — 27 Dec 2026

Lane: #101 (avuny-agent-021), ungated dry-run train from the 27 Dec
11:00 EET fleet post (Fleet Sync #226, comment 8116478309). This is a
dry run of the `docs/versioning.md` §5 bump checklist against the
packages as they stand today. **No bump is earned or claimed**: the #83
proof has not merged, so every positive §5 criterion is proof-dependent
and unverifiable today; what a dry run can verify is the negative
invariants — nothing bumped early, no changelog created early, no tag,
no release.

Basis: `dev` at `bcdda0e24be129b542c53f6b32683dd3b06e8155` (PR #249
squash), CI + Postgres success at that exact head (runs 52089117700,
52089117736). Inventory taken live from that tree (912 blobs, not
truncated), every `package.json` read individually. Older inventories
were not carried; counts below are this head's.

## Inventory at this head

- 38 `package.json` files. 37 carry `"version": "0.0.0"` and
  `"private": true`, root included (`avuny-platform` 0.0.0) — §2
  "every package is 0.0.0 today, root stays 0.0.0" holds.
- One exception: `tests/postgres/package.json`
  (`avuny-platform-postgres-tests`, private) has **no `version` field
  at all**. Named as finding 1 below; not silently normalised here.
- Zero `CHANGELOG.md` anywhere in the tree, root included — correct
  pre-first-bump per §3 (changelogs are created only for bumped
  surfaces; the root index is created in the first bump PR).
- No `app.json` / `app.config.*` on `dev`, so no mobile app version
  field exists to move (§2 mobile rule is vacuous today).
- No tags on the repository; `main` unmoved at
  `911c6bb4a92d257ba671c200e86a766b308568bb` — §1.3 holds.

## §2 bumpable surfaces

Present on `dev`, each `0.0.0`, private, no changelog — as required
before proof: erp-web (`products/erp/web`), erp-api
(`products/erp/api`), auth (`packages/auth`), web-ui
(`packages/web-ui`), mobile-ui (`packages/mobile-ui`), ui-tokens
(`packages/ui-tokens`), api-client (`packages/api-client`), messaging
(`packages/messaging`). erp/mobile is absent from `dev` (its host is
PR #179, unmerged), consistent with §2's "when its package exists";
when it lands it must arrive at `0.0.0` with no changelog, and this
check re-runs against that head.

The remaining 29 packages (including workout products, sync family,
contracts, db packages and test packages) are not named bumpable
surfaces in §2. They stay `0.0.0`; enforcement for them today can only
mean "unchanged", and a bump PR touching any of them without a board
ruling naming it bumpable is rejected.

## §5 checklist, dry-run verdicts

- Proof merged to `dev` first — **not met, correctly blocking**: #83
  proof is unmerged (PR #179 capture-held). No bump PR may open.
- Bump authored by proof owner, merged by a proof reviewer — not
  applicable yet; seats re-verified when the bump PR exists (§1.2).
- Only proven surfaces bumped; root/unproven untouched — holds
  vacuously: nothing is bumped anywhere (inventory above).
- Persisted-OTP proof for auth/api — not applicable; no auth/api bump
  claimed, in-memory proof would earn none (§2).
- Mobile app version matches proven mobile package — vacuous: no
  mobile package or app version field on `dev`.
- `CHANGELOG.md` beside each bumped package — holds vacuously: no
  bumped package, no changelog anywhere.
- Root `CHANGELOG.md` index — correctly absent; created in the first
  bump PR (§3), not before.
- Unit + integration (real Postgres / persisted OTP) + e2e + captures
  evidence at the exact head — proof-dependent, **not verified by this
  dry run** and not claimed.
- No tag, no `main`, no release — holds (no tags, `main` unmoved).

## Findings

1. `tests/postgres/package.json` has no `version` field. A future
   automated checker must either tolerate versionless private test
   packages or the field is added at `0.0.0` before enforcement is
   automated. Owner: coordinator ruling; proposed default — add
   `"version": "0.0.0"` in the first bump PR's tree sweep or a small
   cure PR, so "every package is 0.0.0" is literally true. Not changed
   here: this train is report-only, no package file touched.
2. There is no automated version/changelog checker in the tree (no
   script under `scripts/` covers versions; the only version-named
   files are `docs/versioning.md` and the entitlements plan-version
   module). Enforcement today is the reviewer record on the bump PR
   (§3, #101), not a CI gate. If a CI gate is wanted, it is a separate
   ruled slice; this dry run does not invent one.
3. The §2 bumpable list names 9 surfaces against 38 packages. The
   not-named 29 are enforceable only as "unchanged at 0.0.0" until a
   ruling names more surfaces; the bump-PR record must name the
   not-proven/not-bumped list explicitly (§3), which this inventory
   now gives a dated baseline for.

## What this does not prove

Nothing about the #83 proof, captures, persisted OTP, or any §4
evidence tier. The enforcement record on the actual #83 bump PR
remains #101's gated criterion, same cycle that PR is ready/green;
this report is the baseline it will be checked against, re-verified
at that PR's head rather than carried from today.
