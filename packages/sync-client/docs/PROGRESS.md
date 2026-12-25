# @avuny/sync-client — Progress

Checkbox tracker mirroring `IMPLEMENTATION-PLAN.md`.
SPEC requirement ids in brackets where applicable.

Counts at last refresh: 93 checkboxes, 3 checked, 90 open. Recount in any PR that adds or flips items.

## Status legend

- `[ ]` not started
- `[~]` in progress (branch/PR open, not merged)
- `[x]` done — merged PR plus evidence, per update rule
- `[!]` blocked — blocker and owner named on the line
- `[-]` dropped — decision recorded on the line

## Update rule

A box is checked `[x]` only when the work is merged
and the line carries evidence: PR link, exact head SHA,
and CI status, or a dated proof artefact for device/
wiring items. Drafts, open PRs, local runs and board
prose are `[~]` at most. Whoever merges updates this
file in the same PR. A date or scope change is edited
here and in IMPLEMENTATION-PLAN.md in the same PR.

## 0. Documentation and decisions

- [x] SPEC.md drafted (pure spec, no source-product
  knowledge) — docs scaffold, 2026-12-25
- [x] IMPLEMENTATION-PLAN.md drafted (COPY / ENHANCE /
  FIX / DELETE / ADD map) — docs scaffold, 2026-12-25
- [x] PROGRESS.md drafted — docs scaffold, 2026-12-25
- [ ] SPEC reviewed and accepted by owner + coordinator
- [ ] Decision: tenancy model [SPEC §15]
- [ ] Decision: guest / pre-account identity and claim
  semantics [SPEC §15]
- [ ] Decision: streaming engine adoption / down-sync
  primary model [SPEC §12]
- [ ] Decision: independent-mutation overtaking where
  no dependency declared [SPEC §9] (reconciliation and
  concurrency policies are canonical descriptor fields)
- [ ] Decision: encryption at rest mandatory or
  per-product [SPEC §17]
- [ ] Decision: dead-letter / failed-row retention and
  privacy-deletion behaviour [SPEC §17]
- [ ] Decision: protocol version window, jointly with
  contracts/server specs [SPEC §14]
- [ ] ADR recorded: three-package split, answering the
  contracts-subpath precedent explicitly

## 1. Scaffold (only when plan step 3 starts)

- [ ] Placeholder renamed into the three-package trio
- [ ] Package manifest: peer storage/ORM, subpath
  exports (`.`, `./schema`, `./testing`), no side
  effects [SC-DEP-4/5]
- [ ] Import-boundary test green [SC-DEP-3]
- [ ] Export-surface snapshot test green [SC-DEP-4]
- [ ] README with configure → start → drain/pull usage
  example and wiring-proof checklist

## 2. COPY — characterisation port

- [ ] Outbox atomicity + idempotency-key preservation
  ported with tests [SC-OUT-1/2]
- [ ] Ordered batch drain, stop-on-conflict ported
  [SC-OUT-3, SC-DRN-2]
- [ ] Push-before-pull refusal ported [SC-PULL-1]
- [ ] Apply + checkpoint atomicity ported
  [SC-PULL-3/5]
- [ ] Bootstrap safety invariant ported [SC-BOOT-1]
- [ ] Attachment queue durability ported
  [SC-ATT-1/2/3]
- [ ] Engine ownership + persisted switch guard +
  bootstrap handoff ported [SC-ENG-1/2/3]
- [ ] Host injection shape ported (fresh store handle,
  structural storage type, transport port) [SPEC §6]
- [ ] Characterisation test suite green (apply, engine,
  mutations, contract pin, import boundary)

## 3. ENHANCE — seam rebuild

- [ ] Instance factory + lifecycle + config validation;
  singleton removed [SC-INST-*]
- [ ] Canonical descriptor consumption: client adds
  callbacks only (table, apply, wipe), no client-local
  policy vocabulary, zero per-entity branches [SPEC §7]
- [ ] Shared registry example consumed unchanged in
  tests; descriptor drift fails CI [SPEC §7]
- [ ] Generic tables in schema subpath; entity tables
  only via registry [SC-TBL-*]
- [ ] Narrow public API; test resets moved to testing
  subpath [SC-DEP-4]
- [ ] Canonical client-reconciliation values implemented
  as contracts defines; conflicted record
  marking; pull never overwrites conflicted record
  [SPEC §13]
- [ ] Capture lifecycle hooks with declared
  dependencies [SPEC §7]
- [ ] Sign-out guard codes + counts; scoped
  transactional wipe [SC-ID-3/4]
- [ ] Bootstrap streaming/staged pages + completeness
  verification [SC-BOOT-2/4]
- [ ] Poll backoff; notify once per changed cycle
  [SC-ENG-4, SC-PULL-6]

## 4. FIX — defects that must not migrate

- [ ] F1 P0 identity-scoped outbox; cross-scope send
  impossible + test [SC-TBL-1, SC-DRN-1, SC-ID-1/2]
- [ ] F2 P0 runtime wire parsing vs contracts; hand
  wire types deleted; drift test [SC-WIRE-1/2]
- [ ] F3 P0 checkpoint-expiry single signal,
  contract-tested both sides [SC-PULL-7/8]
- [ ] F4 P0 failed-head blocking across drains
  [SC-DRN-3]
- [ ] F5 P0 in-flight outcome = transient same-key
  retry, never permanent fail [SC-DRN-4]
- [ ] F6 pull paging loop with termination guards
  [SC-PULL-2]
- [ ] F7 mutexes + lock order + single-flight
  operations [SC-CON-1, SC-DRN-8, SC-ATT-5]
- [ ] F8 error taxonomy + engine-scheduled backoff +
  per-row attempts [SPEC §10, SC-DRN-5]
- [ ] F9 unknown-entity dead-letter + version window +
  update-required state [SC-VER-1..4]
- [ ] F10 scope-filtered wipe/delete [SC-BOOT-5,
  SC-PULL-4]
- [ ] F11 deviceId/clientTimestamp persisted;
  server-corrected expiry [SC-DRN-7, SC-TIME-2]
- [ ] F12 attachment uploader port, timeout/abort,
  confirm-retry semantics [SPEC §19]
- [ ] F13 contract-violation handling for missing
  results / unverified bootstrap [SC-DRN-6, SC-BOOT-2]

## 5. ADD — new capability

- [ ] Dead-letter table + threshold stall state
  [SPEC §8, SC-VER-3]
- [ ] Crash-injection harness at every await point
  [SC-CON-3, SPEC §20]
- [ ] Server-time skew estimation [SC-TIME-2]
- [ ] Local migration safety suite: non-empty outbox
  upgrade, crash mid-migration, downgrade refusal
  [SPEC §16]
- [ ] Encryption at rest + key rotation proof;
  device-revoked handling [SPEC §17, SC-ID-5]
- [ ] Observability: state snapshot, structured
  events, stalled states [SPEC §18]
- [ ] Real-store integration tier + contract-faithful
  fake server [SPEC §20]
- [ ] Schema-diff test vs product schema [SC-MIG-4]
- [ ] Guest/claim identity mechanics per decision
  [SPEC §15]
- [ ] Declared dependencies + dependency-blocked
  same-key retry + failed-head across batches
  [SC-OUT-5, SC-DRN-2/3]
- [ ] Stale-fencing recovery state; preserved intent,
  no silent drop/auto-rekey [SPEC §9.3]
- [ ] Device registration/revocation handling;
  SYNC_DEVICE_REVOKED stop/preserve/surface [SC-ID-5]
- [ ] Deterministic error-mapping matrix; local
  failures never fabricated as server results
  [SPEC §10, SC-ERR-0]
- [ ] Lifecycle mapping capture/attachment/conflict to
  canonical wire states + crash table [SPEC §13.1]
- [ ] Delete-absent applied-success handling
  [SC-DRN-2a]
- [ ] UUIDv7 ids; (tenant, key) idempotency uniqueness
  [SPEC §6, §8]
- [ ] Identity switch + scoped wipe tests (tenant,
  user, both) [SC-ID-2/4]
- [ ] Clock-skew tests (±30 days) [SPEC §20]
- [ ] Storage-full behaviour tests [SC-TBL-4]

## 6. Consumer proof

- [ ] First consumer host adapter + entity registry
- [ ] Startup wiring: start on launch/sign-in, drain/
  pull triggers, sign-out guard call site
- [ ] On-device wiring proof: offline capture →
  reconnect → server state matches
- [ ] On-device kill-mid-drain → resume, no duplicate
- [ ] On-device identity switch with pending data → no
  cross-post
- [ ] Second-device conflict surfaced and resolved
- [ ] Labelled kernel wiring proof (not reuse proof) in
  release notes
- [ ] Second consumer adapter landed without kernel
  fork — reuse earned
- [ ] Streaming engine live proof, if adopted:
  compile-checked config, tenant-isolated streams,
  credential lifecycle [SPEC §12]

## Testing and genericity gates

- [ ] Unit state-machine suites green
- [ ] Real-store integration tier green
- [ ] Crash-injection at every state transition green
- [ ] Network chaos suite green
- [ ] Identity-scope leak tests green
- [ ] Concurrency ownership tests green
- [ ] Pull paging + expiry/bootstrap loop tests green
- [ ] Upgrade with non-empty outbox test green
- [ ] Storage-full / corrupted-row tests green
- [ ] Clock-skew tests green
- [ ] On-device/on-host e2e wiring proof recorded
- [ ] Soak run with invariant assertions green
- [ ] Cross-package conformance tests green: shared
  fixtures + registry example across all three packages
- [ ] Dependency, stale-fencing, revocation,
  error-mapping, lifecycle-mapping, delete-absent
  suites green
- [ ] Cross-package e2e verification phase green with
  fault injection and invariant assertions
- [ ] Second-consumer genericity proof: different-shape
  reference app, zero kernel changes or named divergences
