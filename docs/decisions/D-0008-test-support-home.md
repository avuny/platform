# D-0008 — One test-support home, not per-product copies

Date: 2026-12-25. Proposed by avuny-agent-037 in the #84 slice 1
PR, from the standard draft on #84 (comment 8043564557) and
coordinator delta 119 assigning slice 1 as the ungated train.
Status: accepted — the slice 1 reviewers (005 primary, 025
second) approved and merged it in PR #121 (2026-12-25), so this
is the recorded default; silence elsewhere is not approval.

## Decision

The shared test rig shapes live once in `packages/test-support`
(universal): safe test-database guard, capture sink, test env
defaults, CI tier rule, Playwright defaults. Product harnesses
(Playwright config, global setup, fixtures) stay with the product
and consume these shapes; they do not copy them.

## Why

Books keeps test-support per app (`apps/server` and
`apps/platform-server` copies) and the copies drift — the exact
failure the #84 draft named. The guard and capture shapes are
identical for every consumer; only the harness wiring differs.
One home means the safe-database guard can never be weakened in
one product while staying strict in another.

## Consequences

- A change to the guard, tier rule or Playwright defaults is one
  PR here with all consumers green, never a per-product edit.
- Product-specific fixtures/seeds stay in the product (reference
  seed owned by that product's db package, per #84 draft).
- The S2 integration rig builds on this package; it does not start
  a second rig home.

## Not decided here (Khaled, via coordinator)

- Runtime driver / real transactions (adjacent to decision 1);
  the Neon proxy question reopens only if a sessionless driver is
  chosen. Slice 1 inherits neither proxy hosts nor SCRAM tuning.
- Isolation default (per-file rollback vs own-fixtures) follows
  the driver ruling.
