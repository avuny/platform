# @avuny/sync-client — Specification

Status: draft. This document is the
normative specification of the reusable client sync
engine. It defines behaviour, invariants, ports and
conformance criteria only. Implementation history,
migration notes and progress live in
`IMPLEMENTATION-PLAN.md` and `PROGRESS.md`.

Normative language: MUST / MUST NOT are requirements;
SHOULD is a strong recommendation that requires a
recorded reason to deviate from; MAY is optional.
Requirement identifiers (`SC-<area>-<n>`) are stable:
tests, reviews and progress entries cite them, and an
identifier is never reused for a different requirement.

Open questions are marked **DECISION NEEDED** with the
options and the cost of each. Code MUST NOT be written
against a DECISION NEEDED item until the decision is
recorded in this file by amendment.

## 1. Purpose

`@avuny/sync-client` is a server-authoritative,
offline-first sync engine for a client application,
which may run on one or many devices per user. The
client captures user intent locally,
durably, and without connectivity; the server is the
authority that accepts, rejects, or conflicts each
mutation; the device applies server state through a
checkpointed change feed or a streaming inbound engine.

The package owns the mechanics that are identical for
every product: durable outbox, ordered idempotent
mutation drain, checkpoint pull and bootstrap, conflict
surfacing, attachment upload queue, inbound-engine
ownership, identity scoping, failure taxonomy,
scheduling, and sync observability. The product owns
everything domain-shaped: entity tables, payload
schemas, apply mappers, conflict policy, user interface,
authentication, and transport.

## 2. Scope and non-scope

In scope:

- Local persistence of pending mutations (outbox) with
  atomic local-write-plus-enqueue.
- Ordered, idempotent push of mutations to the server.
- Checkpointed pull of server changes, paged, with
  atomic apply-plus-checkpoint-advance.
- Bootstrap (full snapshot replace) with data-safety
  invariants.
- Client role in conflicts: detection surfacing,
  resolution submission, no silent overwrite.
- Durable attachment upload queue
  (presign → upload → confirm).
- Inbound engine ownership: checkpoint polling engine
  and an optional streaming engine behind a port, one
  owner at a time, persisted switch state.
- Identity scoping: every queue, checkpoint and wipe is
  scoped by the canonical identity key (§3, §15).
- Sign-out and identity-switch guards.
- Local schema migration safety with a non-empty
  outbox.
- Observability: state, metrics, events, health surface.

Out of scope:

- Server behaviour. The wire contract is owned by
  `@avuny/sync-contracts`; server semantics by
  `@avuny/sync-server`. This package MUST treat the
  server as untrusted input and validate at the
  boundary (§13), but it does not define server rules.
- Domain rules: pricing, totals, eligibility, posting,
  approval, or any product workflow. The engine moves
  opaque, product-validated payloads.
- User interface, navigation, localisation of strings.
  The engine returns codes and counts; the product
  renders language.
- Authentication and session management. The host
  supplies an authenticated transport; the engine
  classifies auth failure and stops (§10).
- Encryption primitives and key storage. The engine
  states requirements (§17); the host supplies the
  encrypted store and keys.
- Peer-to-peer sync, multi-master writes, CRDT merge.
  One server authority; conflicts are explicit.
- Background execution guarantees of any OS. The engine
  MUST be correct when killed at any point and resumed
  later; it MUST NOT assume it keeps running.

## 3. Terminology

- **Tenant**: the isolation boundary, always present.
  Opaque string id. A single-user application uses a
  synthetic tenant; there is no tenant-less mode.
- **Identity key**: the canonical key defined by
  `@avuny/sync-contracts`, composed of the mandatory
  tenantId plus userId and deviceId where the product
  uses them. User and device are explicitly optional
  components: absence is a distinct, recorded value in
  the key, never an omitted filter. The identity key
  scopes all local sync state; a change to any present
  component, or to which components are present, is an
  identity switch (§15).
- **Mutation**: one client-originated intent:
  idempotency key, entity name, entity id, operation
  (create / update / delete), opaque patch payload,
  base version, schema version, client timestamp.
- **Outbox**: durable local queue of mutations not yet
  acknowledged by the server.
- **Drain**: one attempt to push pending mutations in
  order and record per-entry results.
- **Checkpoint**: opaque, monotonic server position.
  The client stores it; it never interprets, compares
  arithmetically, or fabricates it.
- **Change**: one server-originated record update or
  tombstone in the pull feed.
- **Bootstrap**: replacing the local synced store with
  a server snapshot at a checkpoint.
- **Conflict**: server rejection because the mutation's
  base version is not the current server version.
- **Dead-letter**: durable local record of data the
  engine could not apply or send, kept for diagnosis
  and recovery, never silently dropped.
- **Host**: the consuming application, which supplies
  ports (§6).
- **Registry**: the canonical entity descriptors defined
  by `@avuny/sync-contracts`, consumed by the client
  with client callbacks added (§7). The client extends
  the descriptor; it never redefines it.
- **Dependency**: a declared prerequisite mutation, by
  idempotency key, that must be applied before a
  dependent mutation may apply (§9).
- **Stale fencing**: server refusal of mutation intake
  because the client has been offline beyond the
  declared offline window (§9.3).

## 4. Dependency rules

- SC-DEP-1: The package MUST import only
  `@avuny/sync-contracts` (runtime) plus peer
  dependencies for local storage / ORM declared in its
  manifest. It MUST NOT import any product package,
  any UI framework, any platform SDK (mobile, desktop,
  browser), any streaming-sync SDK, or any server
  package.
- SC-DEP-2: The dependency direction is a strict DAG:
  contracts at the bottom; this package and the server
  package side by side, neither importing the other;
  products on top.
- SC-DEP-3: Import boundaries MUST be enforced by an
  automated test that fails CI on a forbidden import,
  not by convention or review alone.
- SC-DEP-4: The public API MUST be a narrow, named
  surface with subpath exports for schema and testing
  helpers. Test-only resets and internals MUST NOT be
  exported from the main entry. Export surface MUST be
  pinned by a snapshot test; widening it is a reviewed
  change.
- SC-DEP-5: The package MUST declare no side effects
  on import. Importing it MUST NOT open storage, start
  timers, or read configuration.

## 5. Instance model

- SC-INST-1: The package MUST export an instance
  factory (working name `createSyncClient(host)`)
  returning an independent client instance. There MUST
  NOT be a module-level configured singleton that
  silently overwrites prior configuration.
- SC-INST-2: Two instances in one process MUST NOT
  share mutable engine state (queues, timers, mutexes,
  listeners). They MAY share a storage file only if
  their identity scopes are disjoint and §15 rules hold;
  otherwise the host MUST give each instance its own
  store.
- SC-INST-3: An instance has an explicit lifecycle:
  `created → started → stopped`, plus `disposed`.
  Starting twice, draining before start, or using after
  dispose MUST fail loudly with a typed error, never
  silently no-op.
- SC-INST-4: `stop()` MUST cancel timers, refuse new
  work, and leave durable state exactly as a crash
  would: no partial acknowledgement, no checkpoint
  advance without apply.
- SC-INST-5: Configuration is validated at creation.
  Missing ports, an empty registry, duplicate entity
  names, or a registry entity without an apply function
  MUST fail creation with a named error listing every
  problem found, not the first one only.

## 6. Host port contract

The host supplies every platform- and product-specific
capability through one host object. The engine MUST
NOT reach around the host for storage, network, time,
randomness, or identity.

Required ports:

- **Storage**: access to the local transactional store
  (structural type; the engine does not import the
  concrete driver). MUST support multi-statement
  transactions with rollback, unique constraints, and
  indexed ordered scans. The host MUST return the
  current store handle on each call; the engine MUST
  NOT cache a handle across an engine switch (§12).
- **Transport**: an authenticated request function
  (method, path, body) returning status + parsed body,
  or throwing a typed transport error. Auth headers,
  base URL, TLS and session refresh are the host's.
  Tenant identity MUST travel in the request path or
  headers as the contracts package defines, never as a
  client-asserted body field the server must trust.
- **Identity provider**: current canonical identity key
  (mandatory tenantId; userId and deviceId where used),
  plus a change notification or a guarantee the host
  stops the instance before identity changes.
- **Id generator**: UUIDv7 ids for idempotency keys and
  attachment ids. Ids MUST be generated once per
  mutation and never regenerated on retry.
- **Clock**: wall-clock now, and a monotonic timer for
  scheduling. The engine MUST NOT trust wall clock for
  ordering, expiry enforcement, or checkpoint logic
  (§16).
- **Attachment byte loader**: given a local reference,
  return bytes or a typed not-found error.
- **Attachment uploader**: perform the byte upload to a
  presigned target with timeout and abort support.
  The engine MUST NOT call a global fetch directly.
- **Logger / telemetry sink**: structured events (§18).
  MUST be safe to call synchronously; engine correctness
  MUST NOT depend on the sink succeeding.

Optional ports:

- **Streaming engine port**: connect / disconnect /
  status / token fetch for a streaming inbound engine
  (§12). Absence means checkpoint engine only.
- **Connectivity signal**: online/offline hints.
  Hints MAY trigger attempts; correctness MUST NOT
  depend on them. A failed attempt is the ground truth.
- **Secure key provider**: for encryption at rest
  (§17).

Host contract rules:

- SC-HOST-1: Every port failure MUST surface as a typed
  error the engine classifies (§10). The engine MUST
  NOT swallow host exceptions or convert them into
  success.
- SC-HOST-2: The host MUST NOT mutate engine tables
  directly. All writes to generic tables (§8) go
  through the engine, inside engine transactions.
- SC-HOST-3: The host owns app lifecycle wiring:
  start on launch/sign-in, drain triggers, sign-out
  guard call site (§15). A consumer that never starts
  the engine has no sync; the package MUST make that
  state observable (§18), not silent.

## 7. Entity registry contract

The product declares every synced entity using the
canonical entity descriptor defined by
`@avuny/sync-contracts`. That descriptor is the single
authority for entity name, writability, payload schema,
capture applicability, the client reconciliation policy
field, and the server concurrency policy field. The
client consumes the descriptor exactly as defined and
adds callbacks only; it MUST NOT redefine, rename,
subset, default, or alias any descriptor field or value.
The descriptor fields are exactly: `entity`,
`processingMode` (`direct` | `capture`), `readOnly`
(boolean; no separate writable/reference flag),
`serverConcurrencyPolicy` (`version` | `append-only` |
`last-write-wins`), `clientReconciliationPolicy`
(`server-wins` | `keep-local-pending` |
`manual-conflict`), and `patchSchemaRef`. The shared
registry example in contracts SPEC section 5.2
(`record-a`, `record-b`, `reference-c`,
`registryVersion: 3`) is normative here too, supplied
unchanged to client and server.

Client reconciliation policy and server concurrency
policy are separate descriptor fields with separate
meanings: the former governs how the client presents
and resolves a conflict locally; the latter governs how
the server arbitrates concurrent writes. The client
MUST implement the behaviour of every canonical client
reconciliation policy value exactly as the contracts
package defines it, MUST NOT invent client-local policy
names or values, and MUST NOT infer one policy from the
other. A descriptor carrying an unknown policy value is
a contract error at instance creation.

For each canonical descriptor, the client adds only:

- `table`: the local table object for synced rows.
- `apply(tx, change)`: writes one server change (upsert
  or tombstone) inside the engine's transaction.
  MUST be deterministic, MUST NOT perform network or
  timer work, MUST NOT commit or roll back.
- `wipe`: how bootstrap clears this entity's synced
  rows for the current identity key (§11).

Optional client hooks (for example capture pending-state
tracking or a promotion trigger) attach to the
descriptor's canonical capture declaration; they do not
add descriptor fields. Ordering constraints between
mutations are declared per mutation as dependencies
(§9), never as registry folklore.

Registry rules:

- SC-REG-1: Enqueueing a mutation for an unregistered
  or read-only entity MUST fail at enqueue time, before
  any local write.
- SC-REG-2: Applying a change for an unregistered
  entity MUST NOT silently skip (§14 dead-letter).
- SC-REG-3: `apply` MUST honour the absent-field rule
  the contracts define: a field absent from a change
  payload means "unchanged", never "set to null",
  unless the payload schema says otherwise explicitly.
  Product mappers MUST be tested for field-level
  round-trip, including unit/scale traps (minor vs
  major units, decimal strings vs floats). Money and
  quantities MUST NOT pass through binary floats.
- SC-REG-4: Local entity tables MUST carry the identity
  key columns and indexes as §8 requires, and MUST NOT
  rely on foreign-key cascades for sync deletes; the
  wipe/delete order follows the canonical descriptor
  ordering and the client `wipe` callbacks.
- SC-REG-5: The registry is fixed for the life of an
  instance. Adding an entity is an app upgrade (§14),
  not a runtime mutation.

## 8. Generic local tables

The package defines generic tables, exported via the
schema subpath, re-exported by the product's local
schema. Product migrations own DDL execution; table
definitions have one home in this package.

- **outbox**: one row per pending/failed mutation.
  Columns MUST include: monotonic local sequence,
  idempotency key, the identity key columns (tenantId
  always; userId and deviceId recorded as present value
  or explicit absence), entity, entityId, operation,
  patch payload, base version, schema version, declared
  dependencies, client timestamp, attempts, status,
  last error code, next-attempt time. Idempotency
  uniqueness is scoped: the unique constraint is
  (tenantId, idempotency key), never the key alone as a
  global claim.
  SC-TBL-1: Every outbox query (list, count, drain,
  sign-out check) MUST filter by the full canonical
  identity key, including explicit absence of optional
  components. There is no unscoped read path.
- **sync_state**: one row per identity key: checkpoint,
  inbound engine owner, switch-in-progress flag, last
  successful pull/push times, schema version last seen,
  dead-letter count, recovery state (§9.3). Keyed by the
  canonical identity key.
- **attachment_queue**: one row per pending upload:
  identity scope, local reference, parent entity/id,
  state (§13 of attachment lifecycle, §12 numbering
  below), presigned target + expiry, server attachment
  id, attempts, last error.
- **dead_letter**: durable record of unappliable
  changes and permanently failed mutations: identity
  scope, kind, payload, reason code, first/last seen,
  resolution state. Bounded retention (§18, §19).

Table rules:

- SC-TBL-2: Generic tables MUST have unique constraints
  that make double-enqueue of one (tenantId, idempotency
  key) pair and double-registration of one attachment
  impossible at the storage layer, not only in code.
- SC-TBL-3: Indexes MUST support the engine's access
  patterns: outbox by (scope, status, sequence);
  attachment queue by (scope, state); dead-letter by
  (scope, state).
- SC-TBL-4: Storage-full and other write failures MUST
  abort the enclosing transaction and surface as typed
  errors. The engine MUST NOT acknowledge user intent
  it could not durably store, and MUST NOT drop queued
  rows to make room.

## 9. Outbox and drain semantics

### 9.1 Enqueue

- SC-OUT-1 (atomicity invariant): The local record
  write and the outbox row MUST commit in one storage
  transaction. There is no observable state with a
  local edit that will never sync, and none with an
  outbox row for a rolled-back edit. This is the
  package's most important invariant.
- SC-OUT-2: The idempotency key is minted at enqueue,
  stored with the row, and reused verbatim on every
  retry, across crashes, restarts and app upgrades.
- SC-OUT-3: Sequence order is assigned by storage
  (monotonic), never by wall clock. Drain order is
  sequence order within an identity scope.
- SC-OUT-4: Enqueue validates: entity registered and
  writable, payload passes the entity payload schema,
  identity scope matches the instance identity.
  Validation failure MUST leave local state untouched.
- SC-OUT-5: Enqueue MAY declare dependencies: the
  idempotency keys of prerequisite mutations that must
  be applied before this mutation may apply, within or
  across batches. Declared dependencies are persisted
  with the row, sent exactly as the contracts envelope
  defines, and enforced by the server; the client MUST
  NOT rely on batch position alone to express them.
- SC-OUT-6: Editing a record that already has a pending
  mutation: the product declares per entity whether
  mutations coalesce or append. Either way, ordering
  relative to other entities' mutations and the base
  version chain MUST remain consistent, and the rule
  MUST be tested. Silent coalescing that changes
  semantics is forbidden.

### 9.2 Drain

- SC-DRN-1: Drain sends pending mutations for the
  current identity scope only, in sequence order, in
  batches bounded by the contracts limit. It MUST NOT
  send another scope's rows under the current identity,
  under any circumstance, including after identity
  switch with rows left behind.
- SC-DRN-2: Per-entry results: `applied` and
  `duplicate` delete the row; `conflict` and permanent
  `failed` mark the row with the server reason code and
  stop the flush — later mutations MUST NOT overtake a
  conflicted/failed head within the same drain.
  `dependency-blocked` keeps the row pending with its
  original idempotency key, records the blocking
  prerequisite, and schedules retry only after that
  prerequisite is applied; it is neither failure nor
  conflict and MUST NOT mint a new key.
- SC-DRN-2a: An `applied` result for a delete of a
  record already absent server-side (delete-absent) is
  success: the row is deleted locally, dependents are
  unblocked, and the subsequent feed/tombstone handling
  (§11) MUST tolerate the already-absent local row
  without error or resurrection.
- SC-DRN-3 (failed-head rule): A conflicted or
  permanently failed row blocks its dependents in every
  later drain until resolved, retried under a new key
  by explicit product action, or dead-lettered by
  explicit product action. Dependents — declared
  dependencies (§9.1) and later mutations in strict
  order — MUST NOT silently overtake in a later drain
  or a later batch. The server enforces declared
  in-batch dependencies; the client additionally holds
  dependents of a failed or dependency-blocked head
  across batches and drains until the prerequisite
  applies or is explicitly resolved. Independent
  mutations MAY proceed only where no dependency is
  declared and the canonical descriptor permits
  reordering; default is strict order.
- SC-DRN-4: A crash after server apply but before local
  result recording MUST replay as `duplicate`, never as
  a second application and never as permanent failure.
  The client MUST treat an in-flight/unknown outcome as
  transient and retry with the same key; it MUST NOT
  mark a row permanently failed for an outcome the
  server has not definitively decided.
- SC-DRN-5: Transport failure leaves rows pending,
  increments attempts for every row in the attempted
  batch (not only the first), records the error class,
  and schedules the next attempt (§10). Rows MUST NOT
  be deleted or marked failed on transport failure.
- SC-DRN-6: A response missing a result for a sent
  entry, or containing results for unsent entries, is a
  contract violation: affected rows stay pending, the
  event is telemetered, and the drain stops. The engine
  MUST NOT guess outcomes.
- SC-DRN-7: Local expiry policies (for example a
  product rule that a capture older than a threshold
  must not be sent) MUST be declared in the registry,
  evaluated against server-corrected time (§16), and
  result in a visible failed/dead-letter state with a
  reason code — never silent deletion.
- SC-DRN-8: Drain is single-flight per instance (§12
  mutexes). Concurrent drain calls coalesce or queue;
  they MUST NOT double-send a batch.

### 9.3 Stale fencing and recovery

- SC-FENCE-1: When the server refuses mutation intake
  because the client is outside the declared offline
  window (stale fencing, as classified by the contracts
  package), the client MUST preserve every pending
  mutation verbatim: same rows, same idempotency keys,
  same order, same dependencies. It MUST NOT silently
  drop, expire, coalesce, or automatically re-key old
  intent to make it acceptable.
- SC-FENCE-2: The instance MUST enter a distinct,
  user-visible recovery state (queryable in the state
  snapshot, §18) that names the refusal, the pending
  counts, and the recovery path. It is not the auth,
  transient, or permanent-failure state.
- SC-FENCE-3: Recovery flow: stop intake attempts,
  bootstrap or pull to current server state under the
  §11 safety invariants (queued intent untouched), then
  surface each preserved mutation for explicit product/
  user decision: resubmit as new intent, edit, or
  discard through the guarded action. Resubmission is a
  new mutation created by that explicit decision, linked
  to the preserved original for audit; the engine MUST
  NOT perform it automatically.
- SC-FENCE-4: A crash or restart during recovery MUST
  return to the same recovery state with the same
  preserved rows. Recovery state is durable, not
  in-memory.

## 10. Error taxonomy and scheduling

Every failure the engine observes MUST be classified
into exactly one class, and behaviour follows the class:

- **Auth**: credentials expired, forbidden, or
  `SYNC_DEVICE_REVOKED`. Stop draining/pulling, preserve
  the outbox and all queued state exactly, surface a
  typed event distinguishing revocation from session
  expiry, and wait for host re-authentication or device
  re-registration. MUST NOT retry on a timer, MUST NOT
  mark rows failed, MUST NOT wipe.
- **Permanent**: the server definitively rejected this
  mutation (validation, policy, gone). Mark failed with
  reason code, apply the failed-head rule, surface.
- **Conflict**: base-version mismatch. §13 conflict
  flow; not a failure of the engine.
- **Transient**: network, timeout, 5xx, storage
  unavailable server-side, unknown outcome. Rows stay
  pending; retry with backoff.
- **Contract**: response fails runtime validation,
  missing/extra results, unknown error code, schema
  version outside the supported window. Stop the
  affected operation, telemeter, surface. MUST NOT
  apply partially-validated data.
- **Local**: storage full, corrupted local row, host
  port failure. Abort transaction, surface, preserve
  queued data.

Deterministic mapping. The wire classification and
`retryable` flag from `@avuny/sync-contracts`, together
with the HTTP status for whole-request failures or the
per-entry result status for batch failures, map to
exactly one client class; the client MUST NOT re-derive
classification from message text or local heuristics:

| Wire signal | Client class |
| --- | --- |
| classification `auth`, or HTTP 401/403, incl. `SYNC_DEVICE_REVOKED` | Auth |
| per-entry `conflict` result | Conflict |
| per-entry `blocked` result, `SYNC_DEPENDENCY_BLOCKED`, classification `dependency-blocked` | Transient (held, §9.2) |
| classification `permanent`, `retryable: false`, per-entry `failed` | Permanent |
| classification `transient`, `retryable: true`, HTTP 408/429/5xx, transport throw, unknown outcome | Transient |
| classification `stale-client` (`SYNC_STALE_CLIENT`) | Recovery (§9.3), not a failure class |
| response fails schema validation, unknown error code/enum, missing/extra per-entry results, version outside window | Contract |
| storage, host-port, or other local failure with no server response | Local |

- SC-ERR-0: Local failures MUST be reported as local
  outcomes only. The engine MUST NOT fabricate a server
  result, reason code, or per-entry status for a
  mutation the server never decided, and MUST NOT mark
  a row with a server outcome it did not receive.

Scheduling rules:

- SC-ERR-1: Backoff MUST be scheduled by the engine
  itself (exponential with jitter, capped), honouring
  server retry-after hints when present. A backoff
  value that nothing schedules is a defect.
- SC-ERR-2: Auth and contract classes MUST NOT be
  retried automatically. Transient retries MUST be
  bounded by attempt policy that ends in a visible
  stalled state, not infinite silent retry and not
  data deletion.
- SC-ERR-3: Error codes are stable, enumerated in the
  contracts package, and carried through to telemetry
  and dead-letter records. Human-readable text is the
  product's localisation concern; the engine MUST NOT
  hardcode user-facing sentences.
- SC-ERR-4: Unknown server error codes MUST classify
  as contract errors, never as transient-by-default or
  permanent-by-default.

## 11. Pull, checkpoint and bootstrap

- SC-PULL-1 (push-before-pull): Pull MUST refuse to run
  while the current scope has pending outbox mutations,
  so the checkpoint can never advance past local work
  the server has not seen. Refusal is a typed,
  observable state, not an exception the host must
  catch to discover.
- SC-PULL-2: Pull MUST page until the feed reports no
  more changes, applying each page in sequence. A
  single-page pull that ignores a has-more signal is a
  defect. Page size is bounded by contracts; the loop
  MUST terminate on contract violation (non-advancing
  checkpoint with has-more, repeated page) with a
  contract error, not spin.
- SC-PULL-3 (checkpoint atomicity): Applying a page and
  advancing the checkpoint to that page's position MUST
  commit in one local transaction. A crash mid-apply
  re-pulls from the old checkpoint; re-applying the
  same changes MUST be idempotent.
- SC-PULL-4: Changes apply in feed order. Tombstones
  delete local rows in registry-declared order (children
  before parents where the product declares it), scoped
  to the current identity. Deletes MUST NOT touch other
  scopes' rows.
- SC-PULL-5: The checkpoint is opaque. The engine MUST
  store and return it verbatim and MUST NOT parse,
  compare, or synthesise it.
- SC-PULL-6: Listeners/UI notifications MUST fire once
  per completed pull cycle that changed data, not per
  page and not when nothing changed.

Checkpoint expiry:

- SC-PULL-7: Expiry signalling is defined once, in the
  contracts package (status + error code), and the
  client MUST implement exactly that signal. Ambiguous
  dual signalling (success body vs error status) is
  forbidden; contract tests MUST pin the signal on both
  sides.
- SC-PULL-8: On expiry, the engine MUST fall back to
  bootstrap automatically (subject to push-before-pull),
  telemeter the event, and MUST NOT loop
  expiry→bootstrap→expiry: a bootstrap that immediately
  expires again is a contract error state.

Bootstrap:

- SC-BOOT-1 (safety invariant): Bootstrap replaces only
  synced server rows for the current identity scope. It
  MUST NEVER delete or modify: outbox rows (any status),
  attachment queue rows, dead-letter rows, or
  product-declared pending/local-only records.
- SC-BOOT-2: Snapshot fetch MUST page fully and verify
  completeness (counts/checksum where contracts provide
  them) before replacing anything. A partial snapshot
  MUST leave the existing store untouched.
- SC-BOOT-3: Replace-plus-checkpoint-advance MUST be
  one transaction, or a staged swap with equivalent
  atomicity: a crash leaves either the old store with
  the old checkpoint or the new store with the new
  checkpoint, never a mix.
- SC-BOOT-4: Bootstrap MUST NOT accumulate an unbounded
  snapshot in memory; it streams or stages pages within
  a declared memory bound, and fails visibly rather
  than truncating.
- SC-BOOT-5: Wipe scope is the current identity only.
  Wiping other scopes' synced rows during bootstrap is
  forbidden unless the tenancy decision (§15) declares
  one-scope-per-store and the store is provably
  dedicated.

## 12. Inbound engines, ownership, concurrency

Two inbound paths MAY exist: the checkpoint pull engine
(polling) and a streaming engine behind the host port.
Writes always go through the outbox drain; no inbound
engine writes mutations.

- SC-ENG-1: Exactly one inbound engine owns applying
  server state at any time. Ownership is persisted in
  sync_state; the non-owner MUST NOT apply changes.
- SC-ENG-2: Engine switch is a persisted, crash-safe
  state machine: mark switching, stop old owner, hand
  off, start new owner, clear switching. A crash
  mid-switch MUST recover on next start to exactly one
  owner with no double-apply and no lost checkpoint.
- SC-ENG-3: Handoff from streaming to checkpoint (and
  reverse) goes through bootstrap unless the contracts
  define a position mapping both sides implement and
  test. Pretending incremental handoff exists without a
  mapping is forbidden.
- SC-ENG-4: Polling cadence, when polling is the owner,
  MUST back off on repeated failure and MUST NOT
  overlap itself: a slow pull delays the next, never
  runs concurrently with it.
- SC-ENG-5: Streaming connect MUST fetch credentials
  through the host port per connection, MUST handle
  credential expiry by reconnect-with-fresh-credentials
  or fall back per product policy, and MUST surface
  permanent auth failure as the auth class (§10).

Concurrency:

- SC-CON-1: Drain, pull, bootstrap, attachment drain,
  conflict resolution submission, and engine switch are
  mutually exclusive operations per instance, serialised
  by engine-owned mutexes with a declared lock order.
  Enqueue MAY proceed concurrently only if it cannot
  violate push-before-pull or sequence ordering;
  otherwise it queues behind the running operation.
- SC-CON-2: Mutexes are in-process; correctness across
  process death MUST come from durable state
  (transactions, persisted flags), never from locks.
- SC-CON-3: Every operation MUST be safe to interrupt
  by process death at any await point and resume by
  re-running from durable state. This MUST be proven by
  crash-injection tests (§19), not argued.

**DECISION NEEDED — streaming engine adoption.**
Options: (a) checkpoint-only for all products until a
measured need; (b) streaming as an optional per-product
engine behind the port from day one; (c) streaming
primary with checkpoint fallback. Cost of (a): polling
latency and load, simplest correctness story. Cost of
(b)/(c): a second down-sync system to prove live
(compile-checked config, tenant-isolated streams,
credential lifecycle) and the handoff problem in
SC-ENG-3. The engine MUST NOT ship a streaming path
that has never run against a live service.

## 13. Conflicts: client role

- SC-CNF-1: The server owns conflict records and
  policy enforcement. The client surfaces conflicts
  with enough data for a user decision (server version,
  client patch, field diff where contracts provide it)
  and submits resolutions.
- SC-CNF-2: A resolution submission is itself an
  idempotent mutation with a fresh key, based on the
  current server version. Merge resolutions MUST carry
  an explicit merged patch; the engine MUST NOT invent
  merge semantics beyond what the registry policy
  declares.
- SC-CNF-3: While a conflict is unresolved, the
  failed-head rule (SC-DRN-3) holds for dependents.
  The local record MUST be visibly marked conflicted;
  pull MUST NOT silently overwrite a conflicted local
  record.
- SC-CNF-4: Multi-device same-user editing is a normal
  case, not an edge case: conflict surfacing MUST work
  when the conflicting write came from the same user's
  other device, and tests MUST cover it.
- SC-CNF-5: Conflict payloads may contain personal
  data. Retention, display and dead-letter handling
  follow §17/§19 privacy rules.

### 13.1 Lifecycle state mapping

Capture, attachment, and conflict lifecycles have one
canonical wire state vocabulary, defined by
`@avuny/sync-contracts`. Client internal states MUST map
exactly onto those wire states — same names, same
transitions — and MUST NOT introduce client-only states
that the wire cannot express. Local bookkeeping (attempt
counts, next-attempt time) is metadata, not state.

| Lifecycle | Client rule |
| --- | --- |
| Capture | Internal state equals the canonical capture wire state at every observable point; transitions only along canonical edges; retryable vs terminal follows the contracts classification of the deciding result. |
| Attachment | Queue state (§19) mirrors the canonical attachment wire state; `done` only on canonical confirm success; transient return-to-queued only where the wire state permits retry. |
| Conflict | Open/resolved state mirrors the canonical conflict wire state; a resolution submission does not mark resolved until the server result decides it. |

- SC-LIFE-1: Every canonical transition MUST have a
  defined client behaviour for: success, retryable
  failure (stay or return per canonical edge, same
  idempotency key), terminal failure (visible terminal
  state with reason code), and crash between local
  record and server decision (recover to the last
  durable state and reconcile by same-key retry or
  status fetch, never guess).
- SC-LIFE-2: A wire state or transition the client does
  not recognise is a contract error (§10): preserve
  local state, surface, never coerce to a known state.

## 14. Wire boundary, schema versions, unknown data

- SC-WIRE-1: Every server response MUST be parsed at
  runtime against contracts schemas before any field is
  read. Unvalidated payloads and unchecked casts are
  forbidden. Parse failure is a contract error (§10);
  no partial apply.
- SC-WIRE-2: Wire types come from
  `@avuny/sync-contracts` only. Hand-duplicated wire
  shapes in this package are forbidden; a drift test
  MUST pin client expectations to contracts.
- SC-WIRE-3: Request paths, batch limits, page limits
  and error codes come from contracts constants, not
  literals scattered in engine code.

Versioning:

- SC-VER-1: The client declares the protocol/schema
  versions it supports as a window (current and
  previous, minimum), sends its version on every
  request as contracts define, and records the server's
  version from responses. Hard single-version equality
  that forces flag-day upgrades is forbidden.
- SC-VER-2: A server version outside the window is a
  contract error with a distinct code the product can
  render as "update required". The engine MUST stop
  syncing rather than guess, and MUST preserve all
  queued data.
- SC-VER-3: Unknown entity in a change feed: the engine
  MUST dead-letter the change with payload and reason,
  telemeter it, and only then advance the checkpoint
  past it. Silent skip is forbidden. If dead-letter
  volume crosses a declared threshold, the engine MUST
  surface a stalled/attention state.
- SC-VER-4: Unknown fields inside a known entity's
  payload follow the contracts compatibility rule
  (ignore unknown envelope fields, never echo them into
  stored payloads). Unknown enum values are a contract
  violation: surface as a contract error and dead-letter
  with a visible metric; never coerce, map silently, or
  crash apply.
- SC-VER-5: App upgrade with a non-empty outbox is a
  supported, tested path (§16 local migration). An
  upgrade MUST NOT discard, reorder, or re-key queued
  mutations.

## 15. Identity, tenancy, sign-out

- SC-ID-1: The canonical identity key is part of every
  generic-table row and every query. Tenant is always
  present (synthetic tenant for single-user apps); user
  and device components are present or explicitly
  absent, and absence is part of the key. There is no
  code path that reads or sends another identity key's
  queue under the current identity.
- SC-ID-2: Identity switch (tenant change, user change,
  or both) MUST stop the engine, run the sign-out guard
  for the old scope, and start the new scope with its
  own checkpoint and queues. Rows left behind for the
  old scope MUST remain intact and unsent until that
  scope is active again or the product explicitly
  discards them through a guarded, audited action.
- SC-ID-3 (sign-out guard): Before sign-out or identity
  switch, the host MUST be able to query, per scope:
  pending count, failed/conflicted count, attachment
  queue count, dead-letter count. The engine returns
  codes and counts; the product renders the warning.
  Sign-out with pending data MUST require explicit
  product-level confirmation; the engine MUST NOT wipe
  silently and MUST NOT provide an unguarded wipe.
- SC-ID-4: Wipe (when the product confirms) MUST be
  scoped, transactional, and complete for that scope:
  synced rows, outbox, attachment queue, sync_state,
  dead-letter, and local attachment files via host
  callback. Partial wipe states MUST be recoverable or
  detectable on next start.
- SC-ID-5: Where the contracts capability set declares
  device registration, the client MUST register the
  device through the host port before first sync, send
  the registered device component of the identity key,
  and handle `SYNC_DEVICE_REVOKED` as the auth class:
  stop draining and pulling immediately, preserve the
  outbox and all local data, surface revocation
  distinctly from session expiry, and resume only after
  explicit re-registration under host control. Where
  device registration is not declared, deviceId is
  absent from the identity key and the client MUST NOT
  fabricate one. Revocation MUST NOT trigger wipe,
  re-keying, or silent re-registration.

**DECISION NEEDED — local store model.** Tenant is
always the isolation boundary; the open question is
only local layout. Options: (a) one identity key per
local store file, switch = close and open another
store; simplest isolation, wipe = delete file, but
switching cost and duplicated reference data.
(b) multi-key store with identity-key columns
everywhere (this spec's default assumption); switch is
cheap, every query must be key-filtered forever, one
missed filter is a cross-tenant leak. (c) one tenant
per store, multiple users/devices. The decision MUST
be recorded before tables are finalised; SC-ID-1 holds
under every option.

**DECISION NEEDED — guest / pre-account identity.**
Products may capture data before an account exists and
claim it on sign-up. Options: (a) guest scope is a real
identity scope whose outbox rows are re-scoped to the
account scope in one transaction at claim time, keys
preserved; (b) guest data is local-only until sign-up,
then enqueued fresh under the account scope; (c) no
guest capture. Cost of (a): claim must be atomic and
server must accept pre-claim timestamps/keys. Cost of
(b): ordering/base-version semantics restart at claim.
Either way, claim MUST NOT lose, duplicate, or
cross-post a single mutation, and MUST be crash-tested.

## 16. Time, clock skew, local migration

- SC-TIME-1: Ordering never uses wall clock. Sequence
  (local) and checkpoint (server) are the only orders.
- SC-TIME-2: The engine MUST estimate server time from
  server responses where contracts provide it, maintain
  a skew estimate, and use server-corrected time for
  any expiry or age policy. Device clock alone MUST NOT
  expire user data.
- SC-TIME-3: Client timestamps on mutations are
  informational. The engine MUST NOT reject or reorder
  based on them, and MUST tolerate device clocks set
  arbitrarily wrong without corrupting state.

Local schema migration:

- SC-MIG-1: Local store migrations run before engine
  start, are transactional or recoverable, and MUST
  preserve outbox, attachment queue, dead-letter and
  sync_state contents semantically: same keys, same
  order, same scopes, same statuses.
- SC-MIG-2: A migration that cannot preserve queued
  data MUST refuse to run and surface a blocking error;
  it MUST NOT proceed by discarding queues.
- SC-MIG-3: Migration tests MUST include: upgrade with
  pending + failed + conflicted rows, upgrade mid-
  attachment-upload, downgrade attempt (refuse or
  handle explicitly), and crash during migration.
- SC-MIG-4: Generic-table definition changes are
  versioned with the package; each consumer's migration
  obligation is stated in the release notes of the
  change. Silent definition drift between package and
  product schema MUST be caught by a schema-diff test.

## 17. Security and privacy requirements

- SC-SEC-1: Local store SHOULD be encrypted at rest
  with a host-supplied key held in platform secure
  storage. If a product ships unencrypted, that is a
  recorded product decision with a threat note, not a
  default. Key rotation MUST be supported without data
  loss, including with a non-empty outbox.
- SC-SEC-2: Credentials and streaming tokens MUST NOT
  be persisted by the engine, logged, or included in
  telemetry/dead-letter payloads. Tokens are fetched
  per use through host ports.
- SC-SEC-3: Mutation patches and conflict payloads may
  contain personal data. Dead-letter and failed-row
  retention MUST be bounded by a declared policy;
  product deletion/privacy requests MUST have a defined
  local behaviour (purge scope, redact payloads) that
  does not break checkpoint or queue integrity.
- SC-SEC-4: Attachment uploads MUST go only to
  presigned targets returned by the server for this
  identity scope, with timeout/abort, and MUST verify
  size/type constraints client-side before upload where
  contracts declare them. Confirm is authoritative;
  upload alone never marks an attachment synced.
- SC-SEC-5: The engine MUST NOT log payload bodies.
  Telemetry carries codes, counts, sizes, durations,
  and ids only under the product's privacy policy.

## 18. Observability

- SC-OBS-1: The instance MUST expose a synchronous
  state snapshot: lifecycle, identity scope, inbound
  owner, outbox pending/failed/conflicted counts,
  attachment queue counts, dead-letter count, checkpoint
  age (time since last successful pull), last push/pull
  outcomes, current error class if stalled, next
  scheduled attempt.
- SC-OBS-2: Structured events MUST be emitted for:
  enqueue, drain start/result per class, pull cycle,
  bootstrap, checkpoint expiry, conflict surfaced/
  resolved, attachment state transitions, engine
  switch, identity switch, auth stall, contract error,
  dead-letter write, migration run. Events carry stable
  codes; the host sink decides transport.
- SC-OBS-3: A silently broken device MUST be
  detectable: stalled states (auth, contract, repeated
  transient beyond policy, dead-letter threshold) are
  distinct, queryable states, not log lines.
- SC-OBS-4: Health reporting to the server, if the
  product enables it, MUST be opt-in, minimal (counts,
  versions, ages), and MUST NOT include payload data.

## 19. Attachment queue lifecycle

States: `queued → presigning → uploading → uploaded →
confirming → done`, with `failed` (permanent, reason
code) and return-to-queued on transient failure from
any state.

- SC-ATT-1: The queue row is persisted before presign;
  presigned target and server attachment id are
  persisted before upload begins. A crash at any point
  resumes from durable state without re-creating server
  objects unnecessarily and without losing the upload.
- SC-ATT-2: An entry leaves the queue only on server
  confirm success. Upload success alone MUST NOT
  complete it.
- SC-ATT-3: Expired presign re-presigns; transient
  confirm failure retries confirm (not re-upload) unless
  the server says the object is absent; storage-
  unconfigured responses re-queue with backoff, never
  permanent-fail.
- SC-ATT-4: Missing local file is a visible permanent
  failure with reason code, surfaced in state counts;
  it MUST NOT block unrelated attachments or mutations
  unless registry dependencies declare otherwise.
- SC-ATT-5: Attachment drain is single-flight and
  identity-scoped like mutation drain. Uploads MUST
  have timeout/abort via the host uploader port; a hung
  upload MUST NOT hang the engine.

## 20. Conformance and wiring proof

A build of this package is conformant only when all of
the following are demonstrated by automated tests
against a real local store (not only an in-memory
double) and a contract-faithful fake server:

1. Atomicity: kill between local write and enqueue is
   impossible by construction; transaction rollback
   leaves neither.
2. Crash-injection at every await point in drain, pull,
   bootstrap, attachment lifecycle, engine switch,
   identity switch, and migration: no loss, no
   duplicate application, no cross-scope send, no
   checkpoint advance without apply.
3. Ordering: stop-on-conflict, failed-head blocking
   across drains, dependency rules.
4. Identity: tenant switch, user switch, guest claim
   (per decision), sign-out guard counts, scoped wipe.
5. Pull paging beyond one page, expiry→bootstrap,
   bootstrap safety invariant with non-empty queues.
6. Error taxonomy: auth stall, permanent fail,
   transient backoff actually scheduled, contract error
   stops apply, unknown code/entity/version handling.
7. Concurrency: overlapping drain/pull/attachment/
   switch calls serialise; double-send impossible.
8. Clock skew: device clock ±30 days does not expire,
   reorder, or corrupt.
9. Storage pressure: full-store write failure aborts
   cleanly, queues preserved.
10. Import boundary, export surface snapshot, schema
    diff, and wire-drift tests green.

Wiring proof (per consuming product, before the word
"reusable" is used): the product starts the engine on
launch/sign-in, drains/pulls on the declared triggers,
calls the sign-out guard, and demonstrates on a real
device: offline capture → reconnect → server state
matches; kill mid-drain → resume without duplicate;
identity switch with pending data → no cross-post;
conflict from a second device → surfaced and resolved.
An engine that is assembled but never started is not
integrated, and progress records MUST say so plainly.

## 21. Decisions required before implementation

1. Tenancy model (§15): one scope per store vs
   multi-scope store vs one tenant/multiple users.
2. Guest/pre-account identity and claim semantics (§15).
3. Streaming engine adoption (§12): checkpoint-only,
   optional per product, or streaming primary; and the
   down-sync primary model it implies.
4. Whether independent-mutation overtaking (§9) is ever
   allowed where no dependency is declared. (Client
   reconciliation and server concurrency policy values
   are canonical descriptor fields, §7, not client
   decisions.)
5. Encryption at rest requirement (§17): mandatory or
   per-product recorded decision.
6. Dead-letter and failed-row retention bounds (§17,
   §18) and privacy-deletion behaviour.
7. Protocol version window size and update-required
   behaviour (§14), jointly with contracts/server specs.

## 22. Genericity requirements

22.1 The engine MUST serve any application shape: web,
desktop, mobile, server-to-server, single-user
personal, guest/pre-account, and multi-user shared-data
apps; append-only and mutable entities; small and large
payloads within contracts limits. A single-user app
uses a synthetic tenant; tenant is always present,
while user and device are optional identity-key
components, never assumed present.

22.2 No framework or runtime lock-in beyond declared
ports: storage, transport, identity/auth, clock, id
generation, file/attachment bytes and streaming engine
are host ports. The engine MUST NOT import a UI
framework, platform SDK, or a specific database driver.

22.3 The entity registry MUST NOT presume capture/
promotion, financial posting, or any conflict policy;
those are optional product policies declared per entity.
Examples use abstract entities only (record, document,
item).
