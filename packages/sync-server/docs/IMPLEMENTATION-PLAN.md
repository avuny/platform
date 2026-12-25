# @avuny/sync-server — Implementation plan

Companion to `SPEC.md` (pure, product-agnostic) and
`PROGRESS.md` (checkbox mirror of this plan). Unlike the
spec, this plan knows the source: the sync server module
in `avuny/books` at pinned source commit
`a5915c8fb0df00975483138aba51c1e7e4ea9025`
(`apps/server/src/api/modules/sync/**`, 13 routes,
service 1,433 LOC, promotion 1,076, repository 770,
routes 1,116, testing fakes 841; contracts production
839 LOC in `packages/contracts/src/sync/**`; tables
366 LOC / 8 tables in `packages/db/src/schema/sync/**`,
migration `0069_offline_sync.sql`; ~126 server test
cases across 11 spec files and 25 contracts cases at
that commit). Evidence below is from the 2026-12-25
read-only analysis (`~/workspace/sync-analysis/00–04`)
at that pinned commit; file:line references are to that
commit and must be re-verified against it (not moving
`main`) at extraction time, with any newer source change
recorded as a named divergence.

Progress counts at cure: 69 checkboxes, 3 checked, 66 open (see PROGRESS.md).

Authority rule carried into this plan: sync-contracts is
canonical for descriptor fields/values, wire lifecycle
vocabulary, and error classification. This package
extends, never redefines. Every cure item below that
touches vocabulary is a mirror of contracts, not a
server-local dialect.

Verdict carried into this plan: migrate the design, not
the module as-is. About half the server is generic by
effort; the adapter is the hard half. Every books flaw
found in analysis is fixed during extraction, never
copied and fixed later.

## 1. COPY — take with minimal change

These parts are generic, well-shaped, and proven by
their own tests. Copy means: move, rename to kebab-case
universal filenames, re-point imports to
`@avuny/sync-contracts`, keep characterisation tests.

| Source (books) | Destination | Notes |
| --- | --- | --- |
| `sync.repository.ts` (770 LOC) | kernel repository | Zero domain entity references. Add lease columns + queries per FIX-1; tenant filter discipline kept. |
| `sync.rules.ts` | kernel rules | Payload-hash canonicalisation, version rules. Schema-version hard equality does NOT copy (FIX-6). |
| `sync.audit-chain.ts` | kernel audit | Hash-chain core copies; append serialisation is FIX-5. |
| `sync.reconciliation.ts` drift checks | kernel reconciliation | Check classes copy; runner is ADD-4. |
| `sync.attachments.ts` SigV4 presign/confirm core | kernel attachments | Web-Crypto signing, tenant-scoped keys, TTL/cap copy; signature binding is FIX-4. |
| `sync.mapper.ts`, `sync.errors.ts` HTTP map shape | kernel mapper/errors | Exhaustive `Record<SyncErrorCode, ErrorMeta>` pattern copies; books-only codes do not (DELETE-3). |
| PowerSync token signing + YAML rendering in `sync.powersync.ts` (~260 of 429 LOC) | kernel streaming | RS256/kid/membership gate, HS256-refused-in-production, drift-test pattern copy. Stream SQL does not (DELETE-2). |
| `testing.ts` fakes pattern (841 LOC) | `./testing` | Port fakes copy in shape; they must be regenerated against the final adapter port, not copied verbatim. |
| Generic tables in `packages/db/src/schema/sync/tables.ts` (~310 of 366 LOC) | `./drizzle` | 8 tables; entity CHECK lists and org FK do not copy (DELETE-4, ADD-6). |
| Route factory shape `hono-routes/*` (1,116 LOC) | `./hono` factory | Thin-handler shape copies; paths/permissions/error mapping re-decided per SPEC §13, not copied as constants. |
| Service protocol methods in `sync.service.ts` (~800 of 1,433 LOC): postMutations, pull, bootstrap, conflicts, status, health, token, presign/confirm wrappers | kernel service | Split from appliers during copy; the file is mixed generic/domain and must not move whole. |

## 2. ENHANCE — keep the design, generalise the seams

| # | Enhancement | Why |
| --- | --- | --- |
| ENH-1 | Canonical descriptor consumption: server consumes the contracts descriptor verbatim (`entity`, `processingMode` `direct`/`capture`, `readOnly`, `serverConcurrencyPolicy` `version`/`append-only`/`last-write-wins`, separate `clientReconciliationPolicy` `server-wins`/`keep-local-pending`/`manual-conflict`, `patchSchemaRef`; shared example `record-a`/`record-b`/`reference-c` from contracts SPEC 5.2) and adds applier/promoter callbacks only; kernel switch on entity names deleted; no server-local descriptor dialect. | Books compiles entity names into contracts enum (`constants.ts:18-41`), DB CHECKs and the service switch, with delegate/capture/reference and version-conflict/append-only/last-writer-wins vocabularies that must not migrate. SPEC §5.1. |
| ENH-2 | Adapter port formalised from `sync.types.ts` 9 ports + `deps.ts` wiring into one validated adapter object (registry, appliers, promoter, permissions, membership, references, streams, config, activity log, change-feed writer). Construction-time validation, fail fast. | Ports exist in embryo; `deps.ts` is books wiring, not a port. SPEC §5. |
| ENH-3 | Conflict records as columns. Books stores `_clientPatch`/`_resolution` inside the applied-mutations result JSON (`sync.service.ts:701-776`). | Schema-in-JSON blocks querying, retention and privacy deletion. SPEC §6.4. |
| ENH-4 | Bootstrap as true snapshot. Books bootstrap replays sync history (`sync.service.ts:1037-1087`) and grows unboundedly. | SPEC §8.3 consistency + cost requirements. Depends on down-sync decision (Gate G1). |
| ENH-5 | Config surface: limits/TTLs/retention/attachment types/streaming/storage all explicit config with documented defaults; no hidden constants (`constants.ts` values become defaults, not law). | SPEC §5.8. |
| ENH-6 | Observability: metrics + structured logs + health detail per SPEC §14. Books has a health endpoint but no metrics, no per-tenant last-push/pull, silent per-device breakage possible. | Reviewer missed-risk list. |
| ENH-7 | Explicit scope/device capability: tenant always isolation boundary (synthetic single-user tenant), `identityScope` tenant vs tenant+user with exact identity key, `deviceRegistration` disabled/optional/mandatory with `SYNC_DEVICE_REVOKED`; no implicit optionality. Books `deviceId` is client-asserted, no registration/revoke path. | SPEC §3, §11.4. |
| ENH-8 | Error transmission per contracts semantics: every per-entry failure carries `reasonCode` + `classification` + `retryable` agreeing with contracts; auth 401 / authorisation 403 whole-request; conflict is its own status; classification mapping total at compile time. | Books stores failed results permanently, poisoning keys (FIX-1 companion). SPEC §7.4, §15. |

| ENH-9 | Declared batch dependencies enforced server-side: track prerequisites, refuse transitive dependents of failed/conflicted prerequisites with `SYNC_DEPENDENCY_BLOCKED` (classification `dependency-blocked`, retryable, key not burned, no applier call). | Source leaves dependents to client holding; correctness must not depend on it. SPEC §7.3. |
| ENH-10 | Lifecycle internal→wire mapping tables for capture (`rejected`→`VOIDED`, `finalisedId`), attachment (internal `uploaded` never wire), conflict (`superseded` terminal), with retryable/terminal and crash-recovery per state. | Source vocabularies diverge from contracts wire terms. SPEC §7.5, §9, §10A. |
| ENH-11 | Shared registry example fixture + cross-package conformance suite: one descriptor example accepted identically by contracts/client/server; dependency, scope/device, stale-fence, lifecycle and delete-absent cases run across all three packages. | Prevents descriptor/error/lifecycle dialects reappearing per package. SPEC §5.1, §16.11–16.13. |

## 3. FIX — known flaws, fixed during extraction

Each fix ships with the test that would have caught the
books version. No fix, no merge of that slice.

| # | Flaw (evidence) | Fix | Proof |
| --- | --- | --- | --- |
| FIX-1 | **Idempotency crash-recovery poisons the client (P0-above-P0).** Claim placeholder in its own tx (`sync.service.ts:833-859`); replay re-claims, loses `ON CONFLICT DO NOTHING`, returns `SYNC_IDEMPOTENCY_IN_FLIGHT` forever; no lease/TTL on `sync_applied_mutations` (`tables.ts:88-106`); client marks outbox row permanently failed. Comment at `sync.service.ts:49-54` promises the opposite. Possibly live in books today — flag to Khaled separately; books-side fix is its own decision, not silently bundled here. | Claim+apply+complete in one transaction, or leased claim with reclaim on expiry (SPEC §7.2). Transient failures never stored as final result. | Crash-injection test: kill between claim/apply/response; replay converges to one apply. |
| FIX-2 | **Down-sync incomplete.** `insertChange` callers only inside sync module (`sync.service.ts:231,292,350,425,651`, `sync.promotion.ts:209,651`); online CRUD/catalog edits never enter `change_log`; PowerSync undeployed + YAML never compile-checked. Zero proven down-sync systems. | Implement the Gate G1 model: change-feed writer port wired into online writes in-transaction, or streaming primary with scoped fallback. | Online-write visibility test (SPEC §16.4). |
| FIX-3 | **Version-check race.** Read-then-write, no lock, non-unique indexes (`sync.service.ts:154-188`, `tables.ts:64-71`); concurrent same-`baseVersion` updates can both write version N+1. | Unique `(tenant_id, entity, entity_id, version)` in feed + conflict-on-violation, or row lock (SPEC §7.5). | Parallel same-baseVersion test: exactly one applies. |
| FIX-4 | **Attachment signature does not bind size/type.** `UNSIGNED-PAYLOAD`, SignedHeaders=host only; confirm skips HEAD checks when store omits metadata (`sync.attachments.ts:443-454`); parent link unchecked; never run against real S3. | Sign content-length/type (or policy conditions); missing metadata = confirm failure; parent existence + permission checked; content-sniffing policy explicit. | Real S3-compatible presign→PUT→confirm suite incl. oversize/wrong-type rejection. |
| FIX-5 | **Audit append race drops entries.** Read-latest-then-insert `seq+1`, unique collision swallowed by best-effort caller (`sync.audit-chain.ts:79-108`); verify capped at oldest 10,000. | Per-tenant serialised append (advisory lock / retry / queue); paged verify with no recent-entry blind spot; append failure counted + alertable. | Parallel append test: zero dropped; verify past 10k entries. |
| FIX-6 | **Schema-version hard equality** (`sync.rules.ts:32-35`) + silent unknown-entity skip = flag-day upgrade or silent data drop. | Accepted version window (N and N-1 minimum), distinct upgrade-required code, min-version reported in status (SPEC §7.6). | Version-window tests. |
| FIX-7 | **Checkpoint expiry over-eager + no purge.** Any checkpoint older than oldest retained tombstone 410s (`sync.service.ts:932-940`) even if nothing purged; retention stated (90 days, `constants.ts:75`) but no purge job exists for results/tombstones/feed. | Purge jobs on the reconciliation runner; expiry only for actually-purged ranges (SPEC §8.4). | Purge + expiry + bootstrap recovery test. |
| FIX-8 | **Reconciliation never runs.** Job row seeded in migration 0069:129; no runner reads `scheduled_jobs`. | Scheduled runner with run records; missed cadence = health failure (SPEC §12.2). | Seeded-drift detection per class in test deployment. |
| FIX-9 | **No RLS; isolation is discipline.** Policies opt-in only, not applied (`sync_rls.sql:1-30`, Neon HTTP cannot carry `app.org_id`). | Implement Gate G2 tenancy decision; kernel written RLS-ready (tenant on every tx) regardless. | Cross-tenant probe suite on every entry point (SPEC §16.3). |
| FIX-10 | **Promotion saga partial failure visibility.** Lease prevents double-promotion but saga is non-atomic; orphan drafts possible, never auto-cleaned (`sync.promotion.ts:715-899`). | Kernel lifecycle guarantees per SPEC §9: recover path, idempotent/marker-checked steps, reconciliation class for orphans. Saga steps themselves stay product code. | Crash-mid-promotion recovery test with a fake promoter. |

| FIX-11 | **Delete-absent behaviour corrected.** Source behaviour for deleting a never-existing or already-deleted instance does not match the canonical idempotent-delete rule and must not be copied. | Delete-absent returns `applied`: never-existed → `serverVersion` 0, no feed entry/tombstone; already-tombstoned → tombstone version, no second feed entry; replay duplicates the stored result (SPEC §7.5). SPEC stays pure; this correction is recorded here only. | Delete-absent tests: never-existed, already-tombstoned, replay, concurrent delete/delete. |
| FIX-12 | **No stale-client fencing.** Source retention statements do not stop a client returning after the offline window from replaying old intent; replay after idempotency purge could re-apply. | Identity/epoch fence refuses intake outside the supported offline window before any entry applies; bootstrap/recovery advances epoch; old pending intent is revalidated and resubmitted as new intent with new UUIDv7 keys, never replayed verbatim (SPEC §7.7). | Stale-fence tests: fenced batch applies nothing and burns no key; post-retention replay never applies twice; recovery fate of old pending entries. |
| FIX-13 | **Scope/device optionality implicit.** Source treats tenant/user/device scope loosely and device identity as asserted only. | Explicit `identityScope` + `deviceRegistration` config, exact identity key, synthetic single-user tenant, mandatory-mode `SYNC_DEVICE_REVOKED` whole-request refusal (SPEC §11.4). | Scope/device matrix tests across disabled/optional/mandatory and tenant vs tenant+user. |

## 4. DELETE — do not migrate

| # | Item | Reason / destination |
| --- | --- | --- |
| DEL-1 | Promotion saga steps (`sync.promotion.ts` ~1,076 LOC: price-snapshot match, delivery/invoice/payment/stock posting, fiscal-period and quota rules in `deps.ts:273-284`) | Product adapter code for the first hard consumer; kernel keeps lifecycle + lease only. |
| DEL-2 | Stream SQL over domain tables (`sync.powersync.ts` definitions, `sync-config.yaml` content) | Product-supplied stream definitions; also header-only columns (no document lines) must not be copied as a pattern. |
| DEL-3 | Books-only error codes and capture patch schemas (`SYNC_PAYMENT_EXPIRED`, `SYNC_PERIOD_CLOSED`, price-mismatch; `schemas.ts:110-243` capture patches) | Product contracts; kernel sees opaque payloads parsed by appliers. |
| DEL-4 | Entity CHECK constraints and org FK shape in tables/migration 0069; delegate/reference-as-mode and version-conflict/append-only/last-writer-wins descriptor vocabularies | Entity is registry-validated text; tenancy column constrained by product migration per Gate G2. |
| DEL-5 | `deps.ts` wiring and reference checks reading domain tables directly (`deps.ts:206-249`) | Replaced by adapter port (ENH-2). |
| DEL-6 | Locales inside contracts; audit events typed against a product activity-log action type (`constants.ts:143-169`) | Contracts carry codes + message keys; catalogues are product-owned. |
| DEL-7 | Books SPEC/todo/plan docs as-is | Superseded by this package's SPEC.md; stale status headers must not migrate. |
| DEL-8 | Any claim of production proof | Books sync is unwired at startup and PowerSync unproven; migration narrative must say "documented design with unit tests" until SPEC §16 passes. |

## 5. ADD — new work with no books source

| # | Addition | Spec |
| --- | --- | --- |
| ADD-1 | Change-feed writer port + online-write wiring guidance and lint/review rule for products | §5.10, §8.1 |
| ADD-2 | Idempotency claim lease/reclaim machinery + stuck-claim reconciliation class | §7.2, §12.2 |
| ADD-3 | Adapter construction validation + registry validation tests | §5 |
| ADD-4 | Scheduled runner for reconciliation + purge, with run records and health integration | §8.4, §12.2 |
| ADD-5 | Device registry + revocation | §11.4 |
| ADD-6 | Tenancy-ready transaction plumbing (tenant on every tx; RLS enablement path) | §11.1 |
| ADD-7 | Metrics/log correlation surface | §14 |
| ADD-8 | Real-infrastructure test tiers: real Postgres atomicity/isolation/concurrency, real S3, live streaming compile + tenant-only proof, crash injection | §16 |
| ADD-9 | Import-boundary + export-surface snapshot tests; `./testing` fakes regenerated from the port | §4, §16.10 |
| ADD-10 | Privacy/deletion handling for stored payloads vs audit chain (per Gate G5) | §11.3 |

## 6. Sequence and gates

Ordering only; dates are set by the coordinator against
the live board. This package is scaffolded by consumer
need: contracts + client first, server kernel when the
first product api adapter starts. It must not compete
with the platform settings/staging/promotion critical
path, and must not become a third placeholder.

- **Gate G0 — docs accepted.** SPEC.md +
  IMPLEMENTATION-PLAN.md + PROGRESS.md reviewed;
  DECISION NEEDED items (§7) owned and dated.
- **Gate G1 — down-sync model decided** (SPEC §8.1)
  with the tenancy decision G2, before any feed/table
  code. These two choices shape every table; getting
  them wrong is the expensive flaw this plan exists to
  prevent.
- **Phase 1 — kernel core, no HTTP.** Repository, rules,
  service protocol methods, adapter port + validation,
  generic tables via `./drizzle`. FIX-1/3/6/11/12/13 and
  ENH-1/9/10/11 land here with crash/concurrency,
  dependency, scope/device, stale-fence, lifecycle and
  delete-absent tests, including the shared registry
  example fixture. Characterisation tests
  ported from books service/rules/isolation specs
  (~126 server cases exist; port the generic subset,
  rewrite the rest against the port).
- **Phase 2 — conflicts, captures lifecycle, audit,
  reconciliation + runner + purge.** FIX-5/7/8/10,
  ENH-3. Gate: seeded-drift suite green.
- **Phase 3 — attachments + streaming token/render.**
  FIX-4. Gate: real S3 suite; streaming stays
  config-off until live compile + tenant-only proof.
- **Phase 4 — route factory + first product adapter.**
  Thin routes per SPEC §13; adapter for the first
  consumer api; change-feed writer wired into that
  product's online writes (ADD-1) or streaming model
  executed per G1. Gate: SPEC §16.1–16.6 pass against
  real infrastructure in that product.
- **Phase 5 — hard-consumer adapter spike.** Capture/
  promotion-heavy adapter designed against the kernel
  to prove the lifecycle generalises; kernel changes
  from this spike are named divergences reviewed
  against the first consumer staying green. Reuse is
  claimed only after this gate, not after Phase 4.
- **Phase 6 — source convergence decision.** Whether
  the source repo consumes these packages or retires
  its copies, including pricing its own FIX-1 backport.
  No big-bang rewrite of a working capture path.

## 7. Decisions required before code

Mirror of SPEC §17, with plan ownership:

1. Down-sync model (G1): feed-primary / streaming-
   primary / feed-only. Blocks Phase 1 tables.
2. Tenancy enforcement (G2): service-level / RLS /
   schema-per-tenant. Blocks `./drizzle` shape.
3. Retention periods + maximum offline duration.
   Blocks purge defaults, not Phase 1.
4. Capture generality: kernel lifecycle assumed;
   confirm or move §9 out. Blocks Phase 2 scope.
5. Personal-data deletion vs audit chain/stored
   payloads. Blocks audit payload design in Phase 2.
6. Conflict policy defaults + merge resolution in
   kernel or product. Blocks Phase 2 conflict API.

## 8. Risks

- **Kernel-before-consumer.** Scaffolding all three sync
  packages empty repeats the placeholder pattern.
  Mitigation: consumer-need sequencing above; this docs
  set is the scaffold, code waits for the adapter.
- **Adapter is the hard half.** Effort estimates quoting
  "60% generic" understate registry validation, stream
  rendering tests, fakes regeneration and product
  wiring. Plan effort as: kernel extraction ≈ adapter
  build, each with its own review lane.
- **Down-sync indecision** doubles the read surface.
  Mitigation: G1 is a hard gate, not a preference.
- **Tenancy shape change after products migrate** forces
  table rework in every consumer. Mitigation: G2 before
  `./drizzle` ships; tenant column present from day one.
- **First consumer too simple.** Append-mostly entities
  will not exercise conflicts/promotion/attachments at
  scale; calling that "reuse proven" would be false.
  Mitigation: Phase 5 spike; language discipline in
  progress reporting.
- **Source drift.** Books code changes under the plan;
  file:line evidence ages. Mitigation: re-verify each
  COPY/FIX item at extraction; divergence list updated
  in the extracting PR.
- **Reviewer capacity.** Concurrency/crash tests are the
  expensive review surface; lane them explicitly rather
  than discovering review load at Phase 4.

## 9. Testing strategy — verify, do not assume

Testing is a deliverable of this package, not a
follow-up. No production claim without evidence.

- Real-database integration: atomicity, isolation,
  constraints and indexes against the real engine;
  fake-repository tests never substitute.
- Concurrency races: same baseVersion updates, replay
  storms on one idempotency key, concurrent promotion,
  audit append contention; exactly-one outcomes proven.
- Crash and lease reclaim: kill mid-intake, mid-saga,
  mid-confirm; expired leases reclaim, live leases
  refuse retryably, no key ever permanently in-flight.
- Tenant/scope leak suite per route: every endpoint
  probed with another scope's ids, checkpoints and
  keys; no existence leak in errors.
- Real object storage: presign -> upload -> confirm
  against a real endpoint, size/type binding enforced,
  expired and mismatched uploads rejected.
- Live streaming proof if adopted: config compiled by
  the real service, tenant-only visibility proven with
  two scopes, token expiry/rotation exercised.
- Retention purge: applied mutations, tombstones and
  feed purged on schedule; checkpoint expiry decided
  by purged position; bootstrap still correct after.
- Audit tamper and race: mutated history detected,
  concurrent appends never silently dropped.
- Reconciliation runner: scheduled execution proven,
  each drift class seeded and detected.
- Load/soak: sustained batch intake and pull under
  concurrent writers; feed order and checkpoint cuts
  stay gap-free.
- Migration tests: empty and populated databases,
  upgrade and rollback of kernel tables.
- Canonical-descriptor conformance: shared registry
  example fixture accepted identically by contracts,
  client and server; server `serverConcurrencyPolicy`
  enforcement proven separate from client
  `clientReconciliationPolicy`.
- Declared-dependency suite: transitive dependents of
  failed/conflicted prerequisites refused with
  `SYNC_DEPENDENCY_BLOCKED`, no applier call, key not
  burned, resubmission after prerequisite resolution
  succeeds with the same key.
- Scope/device/stale-fence suite: identity-key matrix,
  device disabled/optional/mandatory incl.
  `SYNC_DEVICE_REVOKED`, stale intake refused applying
  nothing, post-retention replay never applies twice,
  old-pending recovery fate.
- Lifecycle mapping suite: capture/attachment/conflict
  internal states expose only contracts wire vocabulary
  (`VOIDED`, `finalisedId`, no wire `uploaded` or
  `rejected`), retryable/terminal per state, crash
  recovery per transition.
- Delete-absent suite per FIX-11.

### Cross-package end-to-end verification phase (all three packages)

One shared phase, described identically in all three
plans, gates any "sync works" claim. A reference harness
runs the real client, server and contracts together
(real local store, real database, real object storage
or faithful local equivalent, real HTTP) with fault
injection: kill client and server at every state
transition, drop/duplicate/reorder/delay responses,
partition then heal, expire leases and checkpoints,
switch identity scope mid-queue, upgrade client with a
non-empty outbox. Invariants asserted after every run:
no lost mutation, no duplicate apply/posting, no
cross-scope leak, checkpoint integrity (applied state
equals feed prefix), conflict visibility, attachment
confirm-only completion. Pass gate: all invariant
suites green in CI plus one recorded on-device/on-host
run per consumer shape. "Flawless" is never claimed;
the claim is exactly the evidence: named suites, named
faults, green runs linked from PROGRESS.md. Any failure
is a release blocker, not a known-issue footnote.

Second-consumer genericity proof: a minimal reference
app with a deliberately different shape (single-user,
non-mobile, no capture/promotion, append-only plus one
mutable entity) consumes all three packages with zero
kernel changes. Any kernel change it needs is recorded
as a named divergence with owner and date before it
lands.
