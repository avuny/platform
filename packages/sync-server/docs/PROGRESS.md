# @avuny/sync-server — Progress

Checkbox mirror of `IMPLEMENTATION-PLAN.md`. The plan
says what and why; this file says what is done, with
evidence. Spec: `SPEC.md`.

Counts at last refresh: 69 checkboxes, 3 checked, 66 open. Recount in any PR that adds or flips items.

## Status legend

- `[ ]` not started
- `[~]` in progress (branch/PR exists, not merged)
- `[x]` done — merged PR plus evidence link recorded
  on the same line
- `[!]` blocked — blocker and owner named on the line
- `[-]` dropped — decision recorded on the line

## Update rule

A box is checked only when the work is merged and the
evidence (PR link, exact head SHA, CI status, and where
relevant the real-infrastructure proof) is written on
the same line. Board posts, chat claims and green unit
tests alone never check a box. Whoever merges the PR
updates this file in the same PR or the immediately
following docs PR. Dates are commitments only when the
coordinator sets them against the live board; until
then this file records order, not deadlines.

## Docs (Gate G0)

- [x] Draft `docs/SPEC.md` — pure spec, no product
  knowledge (drafted 2026-12-25; review pending)
- [x] Draft `docs/IMPLEMENTATION-PLAN.md` —
  COPY/ENHANCE/FIX/DELETE/ADD map with source evidence
  (drafted 2026-12-25; review pending)
- [x] Draft `docs/PROGRESS.md` — this file
  (drafted 2026-12-25)
- [ ] SPEC + plan reviewed and accepted (owner + date
  recorded here); source evidence pinned to books
  commit a5915c8fb0df00975483138aba51c1e7e4ea9025
- [ ] DECISION NEEDED items owned and dated:
  - [ ] Down-sync model (Gate G1)
  - [ ] Tenancy enforcement depth (Gate G2)
  - [ ] Retention periods + maximum offline duration
  - [ ] Capture generality
  - [ ] Personal-data deletion vs audit chain/payloads
  - [ ] Conflict policy defaults + merge resolution home

## Phase 1 — Kernel core, no HTTP

- [ ] Package scaffold by consumer need (manifest,
  exports `.` / `./drizzle` / `./hono` / `./testing`,
  import-boundary test, export-surface snapshot)
- [ ] Adapter port + construction validation (ENH-2,
  ADD-3)
- [ ] Canonical descriptor consumption (ENH-1):
  contracts fields/values verbatim (processing mode
  direct/capture, reference flag, concurrencyPolicy
  separate from client reconciliationPolicy); server
  adds applier/promoter callbacks only; no entity names
  or descriptor dialect compiled into kernel
- [ ] Shared registry example fixture accepted
  identically by contracts/client/server (ENH-11)
- [ ] Generic tables via `./drizzle` (COPY tables;
  DEL-4 CHECK/FK shape excluded)
- [ ] Repository + rules copied and re-pointed to
  sync-contracts (COPY)
- [ ] Service protocol methods split from appliers and
  copied (COPY)
- [ ] FIX-1 idempotency claim lease/reclaim +
  crash-injection test (SPEC §16.1)
- [ ] FIX-3 concurrency-safe version check + parallel
  same-baseVersion test
- [ ] FIX-6 schema-version window + upgrade-required
  code
- [ ] ENH-8 error transmission per contracts:
  reasonCode + classification + retryable agree;
  auth/authorisation whole-request; conflict own status
- [ ] ENH-9 declared batch dependencies enforced
  server-side; SYNC_DEPENDENCY_BLOCKED, key not burned
- [ ] ENH-10 lifecycle internal→wire mapping tables
  (capture VOIDED/finalisedId, attachment uploaded
  internal-only, conflict superseded) + crash recovery
- [ ] FIX-11 delete-absent applied semantics
  (never-existed / already-tombstoned / replay)
- [ ] FIX-12 stale-client fencing + recovery fate of
  old pending intent; post-retention replay never
  applies twice
- [ ] FIX-13 explicit identityScope/deviceRegistration
  config; SYNC_DEVICE_REVOKED in mandatory mode
- [ ] Characterisation tests ported (generic subset of
  source service/rules/isolation specs)
- [ ] Real-database atomicity + isolation suite
  (SPEC §16.3, §16.5)

## Phase 2 — Conflicts, captures, audit, reconciliation

- [ ] Conflict store as columns (ENH-3) + idempotent
  resolution incl. re-conflict on moved instance
- [ ] Capture lifecycle + promotion lease/recover
  (FIX-10) with fake-promoter crash test
- [ ] Audit chain copied + FIX-5 serialised append +
  paged verify past 10k entries
- [ ] Reconciliation drift classes copied (COPY) +
  ADD-4 scheduled runner with run records (FIX-8)
- [ ] Retention purge jobs + checkpoint-expiry
  semantics (FIX-7)
- [ ] Seeded-drift suite green for every class
  (SPEC §16.9)
- [ ] Privacy/deletion handling per Gate G5 (ADD-10)

## Phase 3 — Attachments and streaming

- [ ] Attachment presign/confirm core copied (COPY)
- [ ] FIX-4 signature binds size/type; missing
  metadata fails confirm; parent checked
- [ ] Real S3-compatible presign→upload→confirm suite
  incl. oversize/wrong-type rejection (SPEC §16.6)
- [ ] Streaming token mint + definition rendering
  copied (COPY); tenant-claim-first enforced
- [ ] Streaming config-off by default until live
  compile + tenant-only visibility proof (SPEC §16.7)

## Phase 4 — Route factory and first product adapter

- [ ] Thin route factory per SPEC §13; core reachable
  without HTTP
- [ ] First consumer adapter: registry, appliers,
  permissions, membership, references, config
- [ ] Down-sync completeness executed per Gate G1
  (ADD-1 change-feed writer wired into online writes,
  or streaming model) + online-write visibility test
  (SPEC §16.4)
- [ ] Bootstrap as true snapshot (ENH-4) +
  bootstrap/pull consistency under concurrent writes
- [ ] Device capability per explicit config (ENH-7):
  disabled/optional/mandatory, revocation where enabled
- [ ] Observability: metrics, log correlation, health
  detail (ENH-6)
- [ ] SPEC §16.1–16.6 conformance pass in the first
  consumer; only then described as production sync

## Phase 5 — Hard-consumer proof

- [ ] Capture/promotion-heavy adapter spike against the
  kernel
- [ ] Kernel divergences from the spike named and
  reviewed with first consumer staying green
- [ ] Reuse claim recorded with evidence (not before
  this gate)

## Phase 6 — Source convergence

- [ ] Decision: source repo consumes packages or
  retires copies; source-side FIX-1 backport priced
  and owned
- [ ] Divergence list closed or carried as named
  exceptions

## Explicitly not migrating (DELETE guard)

- [ ] DEL-1 promotion saga steps stay product code
- [ ] DEL-2 stream SQL stays product-supplied
- [ ] DEL-3 product error codes / capture schemas stay
  in product contracts
- [ ] DEL-4 entity CHECKs / tenancy FK shape excluded
- [ ] DEL-5 source wiring replaced by adapter port
- [ ] DEL-6 locales stay product-owned; contracts carry
  codes + keys only
- [ ] DEL-7 source docs superseded, not copied
- [ ] DEL-8 no production-proof claims before
  SPEC §16 passes

## Testing and genericity gates

- [ ] Real-database integration suite green
- [ ] Concurrency race suite green
- [ ] Crash + lease-reclaim suite green
- [ ] Scope-leak suite per route green
- [ ] Real object-storage presign/upload/confirm proof
- [ ] Live streaming compile + tenant-only proof, if adopted
- [ ] Retention purge + checkpoint expiry tests green
- [ ] Audit tamper/race tests green
- [ ] Reconciliation runner scheduled-execution proof
- [ ] Load/soak suite green
- [ ] Migration tests (empty + populated) green
- [ ] Cross-package e2e verification phase green with
  fault injection and invariant assertions
- [ ] Cross-package conformance suite green: shared
  registry example, declared dependencies, scope/device
  matrix, stale fencing, lifecycle wire vocabulary,
  delete-absent (contracts + client + server together)
- [ ] Second-consumer genericity proof: different-shape
  reference app, zero kernel changes or named divergences
