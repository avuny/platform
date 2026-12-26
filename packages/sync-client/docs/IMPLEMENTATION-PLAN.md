# @avuny/sync-client — Implementation plan

Status: draft for owner review. No code until SPEC.md
decisions (§21) are recorded and the sequence gate in
§6 opens. This plan MAY know the source system; SPEC.md
must not.

Source evidence: avuny/books `packages/sync` at pinned
commit a5915c8fb0df00975483138aba51c1e7e4ea9025,
reviewed 2026-12-25 (sync-analysis slices 1 and 3,
reviewer challenge; Codex review cure applied to this
plan). Line references are to
`packages/sync/…` in books unless stated. Source size:
14 modules, ~3,490 LOC; tests 5 files, 44 cases,
~1,433 LOC, all against an in-memory fake.

Progress counts at cure: 93 checkboxes, 3 checked
(docs drafting only), 90 open.

Verdict carried into this plan: migrate the design, not
the package as-is. The protocol core is sound; the
seams (identity scoping, wire validation, concurrency,
error taxonomy, domain coupling, singleton) are rebuilt
during extraction. This is a re-architecture around a
sound protocol, not a copy-paste.

## 1. COPY — take as-is or near-verbatim

These behaviours are correct in books and map directly
to SPEC invariants. Port the logic and its tests first,
as the characterisation suite, before changing seams.

| Item | Source evidence | SPEC |
| --- | --- | --- |
| Outbox atomicity: local write + enqueue in one transaction | `outbox.ts:46-69` | SC-OUT-1 |
| Idempotency key minted once, preserved on retry; duplicate is first-class | `outbox.ts:158-163`, `mutations.ts:33-104` | SC-OUT-2, SC-DRN-4 |
| Sequence ordering, batch drain, stop flush on conflict/failed | `mutations.ts:33-104`, `schema.ts:75-91` | SC-OUT-3, SC-DRN-2 |
| Push-before-pull refusal while outbox pending | `checkpoint.ts:590-661` | SC-PULL-1 |
| Apply + checkpoint advance in one transaction; opaque checkpoint scoped by (tenant,user,device) | `checkpoint.ts:641-659`, `schema.ts:93-120` | SC-PULL-3/5 |
| Bootstrap safety: wipe only synced rows, never outbox/captures/attachment queue | `checkpoint.ts:659-694`, `promotion.ts:172-198` | SC-BOOT-1 |
| Absent-field-keeps-value apply rule; unit/scale guard pattern (amount vs amountMinor) as a test pattern | `checkpoint.ts:131-145,166-588` | SC-REG-3 |
| Attachment queue durability: row before presign, key/id before PUT, leave only on confirm, 503 re-queues | `attachments.ts:49,230-234`, `schema.ts:377-403` | SC-ATT-1/2/3 |
| Engine ownership: persisted owner + switch guard, crash clears stale flag, bootstrap as handoff (no fake incremental mapping) | `engine.ts:49-76,87-101,467-486` | SC-ENG-1/2/3 |
| Streaming behind a port; SDK and its store stay in the app | `host.ts:47-56`, `engine.ts:306-384` | SC-DEP-1, §12 |
| Host injection shape: getDb fresh per call, structural storage type, two-method HTTP port, tenant in path not body | `host.ts:27-98`, `api.ts:15-41` | §6 |
| Import-boundary test approach | `__tests__/import-boundary.test.ts:32-76` | SC-DEP-3 |
| Sign-out guard concept: warn with failed entries named, never wipe silently | `signout.ts:10-29` | SC-ID-3 (shape changes, see ENHANCE) |
| Header-comment documentation density | `checkpoint.ts:26-42`, `engine.ts:10-79`, `schema.ts:3-42` | docs standard |

Characterisation tests to port before seam work:
checkpoint-apply (11), engine (17), mutations (8),
contract entity pin (5, retargeted at
@avuny/sync-contracts), import-boundary (3). They run
against `fake-tx.ts`; keep that tier, add real-store
tier under ADD.

## 2. ENHANCE — right shape, must grow for reuse

| Item | Source evidence | Change | SPEC |
| --- | --- | --- | --- |
| Host port | `host.ts:86-98` configure-once | Instance factory `createSyncClient(host)`; lifecycle states; config validation listing all problems; identity provider + clock + uploader + telemetry ports added | SC-INST-*, §6 |
| Entity handling | `checkpoint.ts:166-588` 420-line switch; `schema.ts:122-376` 11 domain tables hard-imported | Consume canonical descriptor from sync-contracts (authority; client reconciliation and server concurrency are separate descriptor fields); client adds callbacks only (table, apply, wipe); no client-local policy vocabulary; engine has zero per-entity branches | §7 |
| Table injection | `host.ts:90-93` injects 2 tables while domain tables are hard-imported (theatre) | Generic tables defined in package schema subpath; entity tables only via registry | SC-TBL-*, SC-REG-4 |
| Public API | `src/index.ts:17-29` export-* barrel, ~90 symbols incl. test resets and internals | Narrow named API, `./schema` + `./testing` subpaths, export-surface snapshot, sideEffects false, storage/ORM as peer | SC-DEP-4/5 |
| Conflict client | `conflicts.ts:59-71` body building only; policy in header comment | Implement every canonical client-reconciliation value as contracts defines; conflicted local record marking; pull must not overwrite conflicted record; multi-device test | §13 |
| Capture lifecycle | `promotion.ts:60-170` ordering is caller folklore; lease/409/stale-recovery sound | Optional registry capturePolicy with declared dependencies; keep lease semantics client-side as mechanics, product owns meaning | §7 |
| Sign-out guard | `signout.ts:18-23` hardcoded English string, no wipe function, no call site | Codes + counts API; scoped transactional wipe; host call-site is wiring-proof criterion | SC-ID-3/4 |
| Bootstrap fetch | `promotion.ts:172-198` pages correctly but accumulates whole snapshot in memory, ignores counts | Streaming/staged pages, completeness verification, memory bound | SC-BOOT-2/4 |
| Poll loop | `engine.ts:386-465` 60s poll, notifies even when nothing changed | Backoff on failure, notify once per changed cycle | SC-ENG-4, SC-PULL-6 |
| Docs | README host contract good; no usage example, protocol spec outside package, stale TODO | SPEC.md is the protocol home; README gets configure→start→drain/pull example; error catalogue from contracts | §20 |

## 3. FIX — defects that must not migrate

Ranked; P0 items block any second consumer and block
calling the package reusable.

| # | Defect | Evidence | Fix | SPEC |
| --- | --- | --- | --- | --- |
| F1 P0 | Outbox not identity-scoped: no tenant/user/device columns; drain posts everything pending to whatever orgId it is handed. Org switch and user switch both exposed | `schema.ts:75-91`, `outbox.ts:71-89`, `mutations.ts:33` | Scope columns + filtered list/count/drain/sign-out; no unscoped read path; cross-scope send impossible by construction + test | SC-TBL-1, SC-DRN-1, SC-ID-1/2 |
| F2 P0 | No runtime wire validation: every API method returns unknown, callers cast; contracts dev-only | `api.ts:53-103`, `checkpoint.ts:601` | Parse every response against @avuny/sync-contracts schemas; delete hand-duplicated wire types; drift test | SC-WIRE-1/2 |
| F3 P0 | Checkpoint-expiry signalling mismatch: client detects 200-body error, transport throws on HTTP failure, plan says 410 — bootstrap fallback may never trigger | `checkpoint.ts:31-33,602-604`, `api.ts:43-51`, `promotion.ts:238-240` | One signal defined in contracts, implemented exactly, contract-tested both sides; expiry loop guard | SC-PULL-7/8 |
| F4 P0 | Failed-head overtaking: conflict/failed stops one drain, later drains send dependents | `mutations.ts:33-104` + slice-1 R7 | Failed-head blocking across drains until resolve/retry-new-key/dead-letter by explicit action; dependency graph default strict | SC-DRN-3 |
| F5 P0 | In-flight outcome treated as permanent failure path exists client-side (server placeholder bug poisons outbox row forever) | reviewer challenge §3; `mutations.ts` per-entry failed handling | Unknown/in-flight outcome = transient, same-key retry; permanent fail only on definitive server decision. Coordinate with server spec fix; client must survive a buggy/old server | SC-DRN-4 |
| F6 P1 | Single-page pull ignores hasMore; busy-week device catches up at one page per poll | `checkpoint.ts:601` | Paging loop with termination guards | SC-PULL-2 |
| F7 P1 | No concurrency control: drain claims one-worker, no mutex; poll overlaps slow pull; drain/promote/attachment interleave | `mutations.ts:20-21`, `engine.ts:424-433` | Engine-owned mutexes, declared lock order, single-flight operations | SC-CON-1, SC-DRN-8, SC-ATT-5 |
| F8 P1 | Binary error taxonomy: 401/403/400/413 all transient forever; backoff computed but nothing schedules it; attempts incremented only on batch[0] | `mutations.ts:72,107-109`, `outbox.ts:152-155` | Auth/permanent/conflict/transient/contract/local classes; engine-scheduled backoff with jitter + retry-after; attempts per attempted row | §10, SC-DRN-5 |
| F9 P1 | Unknown entities silently skipped while checkpoint advances; schemaVersion hardcoded 1, bootstrap ignores server version | `checkpoint.ts:212-213,585-587,619,683`, `promotion.ts:184-196` | Dead-letter + telemetry + threshold stall; version window, update-required state | SC-VER-1..4 |
| F10 P1 | Wipe/delete scope leaks: bootstrap deletes synced rows across all tenants; apply deletes by id only | `checkpoint.ts:670-675` | Scope-filtered wipe/delete per tenancy decision | SC-BOOT-5, SC-PULL-4 |
| F11 P1 | Enqueue drops deviceId/clientTimestamp (not columns); expiry check depends on patch field presence; 72h expiry on device clock | `outbox.ts:80-81`, `mutations.ts:44-62`, `pos.ts` | Persist both; server-corrected time for expiry policies; visible failed state, never silent drop | SC-DRN-7, SC-TIME-2 |
| F12 P2 | Attachment PUT via global fetch, no timeout/abort; confirm transient failure marks failed unlike presign 503 care; uploading state re-uploads bytes after crash | `attachments.ts:218-224,274-277` | Host uploader port with timeout/abort; confirm-retry semantics; resume states | §19, SC-SEC-4 |
| F13 P2 | Response-shape trust: missing per-entry result handling exists but must be contract-violation class; bootstrap counts unverified | `mutations.ts`, `promotion.ts:184-196` | SC-DRN-6 / SC-BOOT-2 enforcement + tests | SC-DRN-6, SC-BOOT-2 |
| F14 P2 | Decimal helper truncates >6dp, mishandles negatives/invalid (domain helper, but pattern risk) | `pos.ts:27-32` | Not copied (DELETE); registry apply tests must cover scale traps | SC-REG-3 |

## 4. DELETE — do not migrate

| Item | Evidence | Why / where it belongs |
| --- | --- | --- |
| Domain schema: 11 entity tables | `schema.ts:122-376` | Product adapter schema; universal package must not import domain tables |
| applyChange entity switch as engine code | `checkpoint.ts:166-588` | Becomes product registry apply functions; only the absent-field rule and test patterns copy |
| POS helpers: payment expiry, available-qty, decimal parsing | `pos.ts:27-47` | Product policy via registry capturePolicy/expiry hooks |
| Promotion semantics: invoice-before-payment, capture shapes | `promotion.ts:60`, types | Product adapter; engine keeps generic lifecycle mechanics only |
| Hand-duplicated wire types | `types.ts` (234 LOC) | Replaced by @avuny/sync-contracts runtime schemas (F2) |
| Global singleton configure + silent overwrite | `host.ts:100-115` | Instance factory (ENHANCE); do not carry both shapes |
| Test resets in public API | `host.ts:118`, `engine.ts:157` | Testing subpath only |
| Doubled wire path shape from source mount pattern | `api.ts:107-275` | Paths defined once in contracts |
| Hardcoded user-facing strings | `signout.ts:18-23` | Codes + counts; product localises |
| Stale TODO / plan status claims as documentation | TODO.md, plan doc header | SPEC.md supersedes; do not copy status prose |
| Unwired claims as features: startup wiring, quota hook, encryption rotation | README "Deliberately NOT in this package" | Each is its own decision/gate, not migration cargo |

## 5. ADD — new work with no source equivalent

| Item | Why | SPEC |
| --- | --- | --- |
| Identity-scoped generic tables + dead-letter table | F1/F9; guest claim and user switch are design-blocking | §8, §15 |
| Instance factory + lifecycle + config validation | Singleton fights multi-instance, tests, identity switch | §5 |
| Mutex set + lock order + crash-injection harness | F7; correctness across process death must be proven | SC-CON-*, §20 |
| Error taxonomy + engine-scheduled backoff + stalled states | F8; auth must not look like offline | §10 |
| Runtime wire parsing + drift test vs contracts | F2 | SC-WIRE-* |
| Pull paging loop + expiry contract test | F3/F6 | SC-PULL-2/7 |
| Version window + update-required state + unknown-entity dead-letter | Flag-day upgrades and silent drops are the expensive flaws | §14 |
| Server-time skew estimation | Expiry on device clock is wrong under skew | SC-TIME-2 |
| Local migration safety suite (non-empty outbox upgrade, crash mid-migration, downgrade refusal) | Highest data-loss moment; unexamined in source | §16 |
| Encryption-at-rest + key rotation requirements, device-revoked handling | Lost/stolen device story absent in source | §17, SC-ID-5 |
| Observability: state snapshot, structured events, stalled-state surface | Silently broken per-device sync must be detectable | §18 |
| Real-store integration tier (real SQLite) + contract-faithful fake server | Source tests are fake-DB only; rollback/constraints asserted by construction | §20 |
| Export-surface snapshot + schema-diff test | API widening and definition drift must fail CI | SC-DEP-4, SC-MIG-4 |
| Usage example + wiring-proof checklist in README | Assembled-but-never-started must be impossible to mistake for integrated | §20 |
| Guest/claim identity mechanics (per SPEC decision) | No source equivalent; hardest tenancy case | §15 |
| Declared batch dependencies + dependency-blocked handling | Server enforces in-batch dependencies; client declares, holds dependents across batches/drains, same-key retry after prerequisite | SC-OUT-5, SC-DRN-2/3 |
| Stale-fencing recovery state + preserved-intent flow | Offline-window refusal must never drop or auto-rekey old intent | §9.3 |
| Device registration/revocation capability handling | `SYNC_DEVICE_REVOKED`: stop, preserve outbox, surface, explicit re-registration only | SC-ID-5 |
| Deterministic wire-to-client error mapping table | Classification/retryable + status maps to exactly one client class; local failures never fabricated as server results | §10, SC-ERR-0 |
| Lifecycle state mapping (capture/attachment/conflict) | Internal states map exactly to canonical wire states; crash-recovery table per transition | §13.1 |
| Delete-absent success handling | Applied delete of absent record unblocks dependents; feed tombstone tolerates absent local row | SC-DRN-2a |
| Shared registry example consumption | One canonical descriptor example from contracts consumed unchanged by client, server and reference app in tests; drift fails CI | §7, §9 |

## 6. Sequence and gates

Ordering only; dates are set by the coordinator
against the live board and D-0009 queue. Reviewer
correction carried: source-slice January windows were
optimistic by 50–100%.

1. **Docs/ADR gate.** SPEC.md decisions (§21) recorded:
   tenancy model, guest claim, streaming adoption /
   down-sync primary, conflict defaults, encryption,
   retention, version window. Jointly with contracts
   and server specs. No code before this gate.
2. **Contracts first.** @avuny/sync-contracts envelope,
   schemas, error codes, expiry signal, version window.
   Client work does not start against invented shapes.
3. **Characterisation port.** COPY items + ported tests
   green against fake tier; import-boundary and
   export-snapshot tests in place from the first commit.
4. **Seam rebuild.** Registry inversion, instance
   factory, identity-scoped tables, wire parsing,
   mutexes, error taxonomy, paging, dead-letter.
   F1–F5 fixes land here, each with its SPEC-cited test.
5. **Real-store + crash tier.** §20 conformance suite
   against real SQLite and fake server; crash-injection
   at every await point.
6. **First consumer wiring proof.** Workout mobile
   host adapter + registry + startup wiring on a real
   device (offline → reconnect, kill mid-drain,
   identity switch, second-device conflict). Labelled
   kernel wiring proof, not reuse proof: simple
   append-mostly entities will not exercise conflicts/
   promotion depth.
7. **Hardening.** Attachment lifecycle completion,
   observability surface, migration suite, encryption
   rotation proof, performance/battery pass (poll
   cadence, bootstrap memory bound).
8. **Second consumer.** Erp adapter when its offline
   surface is decided; kernel changes for it are named
   divergences reviewed against the first consumer
   staying green. Reuse is earned here, not at step 6.

Placeholder handling: rename the existing `@avuny/sync`
placeholder into the three-package trio while it has
zero consumers; scaffold this package only when step 3
starts, not as an empty shell.

## 7. Risks

- **Kernel-before-consumer**: building seams no product
  exercises repeats the source mistake (assembled,
  never started). Mitigation: step 6 gate before
  hardening breadth; no feature without a consumer or
  a SPEC conformance test.
- **Down-sync indecision**: checkpoint vs streaming
  primary doubles the surface. Mitigation: ADR gate
  step 1; streaming path must run live before it ships.
- **Tenancy shape churn**: table definitions change
  after products migrate if tenancy/guest decisions
  slip. Mitigation: decisions before tables finalise;
  migration suite from the first schema.
- **Adapter is the hard half**: registry/apply/policy
  work in products is where effort concentrates;
  package estimates that ignore adapter effort are
  false precision.
- **Server contract drift**: expiry signal, version
  window and error codes must be pinned jointly with
  contracts/server specs, or F3/F5 recur in new form.
- **Data-loss surface**: sign-out, identity switch,
  guest claim, upgrade, storage-full and device loss
  are one chapter; treat any gap there as P0.

## 8. Definition of done for this package

SPEC §20 conformance suite green on a real store;
wiring proof demonstrated by the first consumer on a
real device; PROGRESS.md checkboxes checked only with
merged PR + evidence links; no DECISION NEEDED item
implemented by assumption.

## 9. Testing strategy — verify, do not assume

Testing is a deliverable of this package, not a
follow-up. No reliability claim without evidence.

- Unit suite per state machine (outbox, drain, pull,
  bootstrap, conflicts, attachments, engine switch).
- Real-store integration: actual SQLite (or declared
  store) transactions, rollback, constraints, indexes;
  fake-store tests never substitute for this tier.
- Crash injection at every state transition: kill
  between enqueue/drain/apply/checkpoint-advance/
  confirm; restart must converge with no loss and no
  duplicate.
- Network chaos: offline, flaky, duplicate, reordered
  and slow responses; auth expiry mid-drain; server
  5xx storms; retry-after honoured.
- Shared registry example consumption test: the
  canonical descriptor example is consumed unchanged;
  unknown policy values and descriptor drift fail.
- Dependency tests: in-batch and cross-batch declared
  dependencies, dependency-blocked same-key retry,
  failed-head protection across drains.
- Stale-fencing tests: intake refusal preserves rows,
  keys and order; recovery state survives restart;
  resubmission only by explicit decision.
- Device revocation tests: stop, preserve, surface,
  no silent re-registration; absent-device capability.
- Error-mapping matrix tests: every wire
  classification/retryable/status combination maps to
  exactly one client class; local failure fabricates
  no server result.
- Lifecycle mapping tests: capture/attachment/conflict
  internal states equal canonical wire states across
  success, retryable, terminal and crash paths.
- Delete-absent tests: applied success, dependents
  unblock, tombstone tolerates absent local row.
- Cross-package conformance tests: shared fixtures and
  descriptor example run against client, server and
  contracts together (see e2e phase below).
- Identity-scope leak tests: tenant/user/guest switch
  with pending rows in every status; nothing posts,
  pulls, wipes or counts across scopes.
- Concurrency: parallel drain/pull/promote/switch
  attempts; exactly one owner wins, others observe
  typed refusal.
- Pull paging: multi-page catch-up, non-advancing
  checkpoint, expiry -> bootstrap -> no loop.
- Upgrade with non-empty outbox: old store, new engine,
  queued mutations preserved in order and key.
- Storage-full and corrupted-row behaviour: visible
  failure, queued data preserved.
- Clock skew: device clock +/- days; no acceptance,
  expiry or ordering decision depends on it.
- On-device/on-host e2e wiring proof per consumer
  shape, plus a soak run (sustained offline/online
  cycling) with invariant assertions.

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
