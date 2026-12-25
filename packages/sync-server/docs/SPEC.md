# @avuny/sync-server — Specification

Status: draft for review. This document is the normative
specification of the reusable server-side sync kernel. It
defines what any conforming implementation must do,
independent of any consuming product. Words MUST, MUST
NOT, SHOULD and MAY are normative. Items marked
**DECISION NEEDED** are open choices that must be
resolved and recorded before the affected behaviour is
implemented; an implementation MUST NOT silently pick a
side. `@avuny/sync-contracts` is the authority for wire
shapes, registry descriptor fields and values, lifecycle
wire vocabulary, and error codes/classification. This
specification extends those definitions with server
behaviour; it MUST NOT redefine, rename, or fork them.
Where this document and contracts disagree, contracts
win and this document is defective.

## 1. Purpose

`@avuny/sync-server` is the server half of a
server-authoritative offline-sync protocol. Devices
capture work while offline and submit it later; the
server is the single authority that accepts, orders,
versions and redistributes that work. The kernel owns
the protocol mechanics that are identical for every
consumer:

- mutation intake with idempotency and per-entry results;
- entity versioning and conflict detection/storage;
- a complete, ordered down-sync feed with checkpoints,
  tombstones and bootstrap;
- an optional capture lifecycle for work that must not
  take effect until a later, explicit promotion step;
- attachment upload authorisation and confirmation;
- streaming-read token minting and stream-definition
  rendering, when a streaming read path is configured;
- a tamper-evident audit chain, drift reconciliation,
  health and observability surfaces.

The kernel knows no domain. Every domain fact — which
entities exist, how a mutation changes them, who may do
what, what a capture means — is supplied by the
consuming product through the adapter port in §5.

## 2. Scope and non-scope

In scope: everything listed in §1, the generic tables in
§6, the HTTP route factory in §13, testing fakes, and
the conformance criteria in §16.

Out of scope, owned elsewhere:

- Wire shapes, error codes and message keys: owned by
  `@avuny/sync-contracts`. This package consumes them; it
  MUST NOT redefine or fork them.
- Device-side storage, outbox, retry scheduling and UI:
  owned by the client package and the consuming app.
- Domain rules, domain tables, domain permissions
  catalogues, seeds and migrations: owned by the
  product. The kernel defines table *definitions* (§6);
  the product owns its database, connection and
  migration history.
- Identity, sessions and membership storage: the kernel
  consumes them through ports (§5); it MUST NOT own
  credentials or session state.
- Object storage itself: the kernel authorises and
  confirms uploads against a configured S3-compatible
  store; it does not store bytes.
- The streaming service itself: the kernel mints tokens
  and renders stream definitions; it does not run the
  streamer.

## 3. Terminology

- **Tenant**: the isolation boundary, always present.
  Every kernel row, query, token and feed entry belongs
  to exactly one tenant. A single-user or personal app
  uses one synthetic tenant per account/installation;
  there is no tenant-less mode. Tenant identity comes
  from authentication/routing, never from a request body.
- **Actor/user**: an authenticated principal acting
  inside one tenant. User scope is explicit configuration
  (§11.4): either tenant-only identity or tenant+user
  identity; it is never inferred from payload fields.
- **Device**: a client installation identified by a
  UUIDv7 `deviceId`. Device registration is an explicit
  configured capability (§11.4), never implicit.
- **Identity key**: the exact scope tuple used for
  idempotency, checkpoint, device and stale-fence state:
  `(tenantId)` in tenant-only mode, or
  `(tenantId, userId)` in tenant+user mode, extended
  with `deviceId` only where §11.4 says so. Null/ absent
  user or device values MUST NOT silently merge scopes.
- **Entity**: a named record type declared in the
  product registry (e.g. a string name). **Entity
  instance**: one record, identified by `entityId`.
- **Mutation**: one client-submitted change in the
  contracts envelope: UUIDv7 idempotency key, entity,
  UUIDv7 entityId, op (`create`/`update`/`delete`),
  opaque patch, `baseVersion`, `schemaVersion`, declared
  batch dependencies (§7.3), and the optional fields
  contracts defines.
- **Capture**: a mutation accepted and stored without
  taking domain effect, awaiting promotion. **Promotion**:
  the product-defined step that turns a capture into
  domain effect. Entities whose canonical descriptor has
  processing mode `direct` apply immediately through the
  product applier; mode `capture` uses §9.
- **Change feed**: the ordered log of accepted changes
  used for down-sync. **Checkpoint**: an opaque,
  monotonic cursor into the feed. **Tombstone**: a feed
  entry recording a deletion.
- **Conflict**: a mutation whose `baseVersion` does not
  match the current server version of its instance.
- **Adapter**: the product-supplied implementation of
  the port in §5. **Kernel**: this package.

## 4. Dependency rules

Dependency direction is a strict DAG:

- This package MAY import `@avuny/sync-contracts`, a
  router library (for the route factory), an ORM/query
  layer for the generic tables, and small pure utilities
  (canonical JSON, hashing, JWT signing).
- This package MUST NOT import the client package, any
  product package, product contracts, or domain code.
  Entity names, patch shapes and permission keys MUST
  arrive through the adapter, never through imports.
- The route factory MUST be separable: the kernel core
  MUST be usable and testable without HTTP, and HTTP
  concerns (status codes, headers, path shape) MUST live
  only in the factory layer.
- The kernel MUST NOT read environment variables or hold
  secrets directly. All configuration, including signing
  keys and storage credentials, is passed in by the
  composition root through the adapter config (§5.8).
- Table definitions are exported via a dedicated subpath
  (`./drizzle`); importing the kernel core MUST NOT
  require a database driver to be configured.
- Testing fakes are exported via `./testing` and MUST
  NOT be reachable from the main entry point.

## 5. Product adapter port

A product integrates by supplying one adapter object.
The kernel MUST validate the adapter at construction
(unknown/duplicate entity names, missing applier for a
`readOnly: false` entity, capture entity without promoter when
promotion is enabled, missing explicit scope/device
configuration in §11.4) and fail fast with a named
error, never at first request.

### 5.1 Entity registry — canonical descriptor consumed

The registry is the canonical descriptor map defined by
`@avuny/sync-contracts`; the server consumes it and adds
callbacks only. It MUST NOT define a server-local
descriptor dialect. Each descriptor carries exactly the
contracts fields, including:

- `entity` (registry key, echoed for validation);
- `processingMode`: `direct` | `capture`;
- `readOnly` (boolean: reference data, server-owned,
  clients MUST NOT mutate; there is no separate writable
  or reference flag);
- `serverConcurrencyPolicy`: `version` | `append-only`
  | `last-write-wins`, the server-enforced policy. The
  server MUST NOT invent synonyms or additional values;
- `clientReconciliationPolicy`: `server-wins` |
  `keep-local-pending` | `manual-conflict`, the
  client-facing policy, a separate field from
  `serverConcurrencyPolicy`. The server validates and
  passes it through where contracts requires, but MUST
  NOT use it to decide apply/conflict outcomes, and MUST
  NOT collapse the two policies into one field;
- `patchSchemaRef` (name + version of the product
  patch/payload schema; the schema itself is opaque to
  the kernel).
Invalid field combinations are rejected at construction
exactly as contracts specifies. The shared registry
example in contracts SPEC section 5.2 (`record-a`,
`record-b`, `reference-c`, `registryVersion: 3`) is the
normative example here too, supplied unchanged.

Server extension is callbacks only, keyed by entity
name: an applier for each `readOnly: false` entity (§5.2) and a
promoter where mode is `capture` (§5.3). The kernel
MUST reject mutations for unregistered entities,
`readOnly: true` entities, and ops the descriptor
does not allow, with per-entry failures (§7), never by
crashing the batch. One shared registry example fixture
is normative across contracts, client and server
conformance suites; a descriptor accepted by one package
and rejected or reinterpreted by another is a defect.

### 5.2 Appliers

For each `readOnly: false` entity: `apply(ctx, mutation, tx)`
returning `{ serverId, version, payload }`, executed
inside the kernel's transaction. The applier MUST
validate references, recompute any derived values, and
MUST NOT trust client-supplied totals, prices, ownership
or timestamps. `ctx` carries tenant, actor, device and
the idempotency key. An applier signals domain failure
by throwing a typed error carrying a contracts error
code; any other throw is treated as transient (§7.4).

### 5.3 Promoter (optional)

Required only if any descriptor has processing mode `capture`.
`promote(ctx, capture, tx-or-saga)` performs the
product steps that give a capture domain effect, plus
optional `precheck` (period/quota/eligibility gates)
run before any step. See §9 for lifecycle semantics the
kernel guarantees around it.

### 5.4 Permissions

A checker for the kernel operations (`push`, `pull`,
`read`, `promote`, `resolve`, `attachments`,
`stream-token`) plus product domain permissions the
applier/promoter consults. The kernel MUST check the
operation permission on every entry point, before any
state change, and MUST NOT cache a positive decision
across requests.

### 5.5 Membership

`isActiveMember(tenantId, actorId)` gating token minting
and, where configured, every sync operation. A revoked
member MUST fail closed immediately, including for
previously issued streaming tokens at next mint (§10).

### 5.6 References

Existence/activity checks for records a mutation points
at. The kernel provides the call site and error mapping;
the product provides the lookup. Reference checks MUST
be tenant-scoped.

### 5.7 Stream definitions (optional)

Product-supplied read-stream queries for the streaming
path. Every definition MUST filter by the tenant claim
as its first predicate; the kernel MUST refuse to render
a definition that does not reference the tenant claim.
Definitions are data, rendered deterministically, with a
drift check (§10.3).

### 5.8 Config

Limits (batch size, pull page size, attachment size and
types), TTLs (presign, token, promotion lease,
idempotency claim lease), retention periods (§8.4),
storage endpoint/credentials reference, streaming
audience/issuer/key id/signing key. Every value MUST
have a documented default or be required; there MUST be
no hidden constants that change protocol behaviour.

### 5.9 Activity log

A human-readable audit sink beside the hash chain
(§12). Best-effort: activity-log failure MUST NOT roll
back an accepted mutation, and MUST be observable
(counter/log), never silent.

### 5.10 Change-feed writer

The port through which **online** domain writes (any
write not arriving as a sync mutation) append to the
change feed inside the same database transaction as the
domain change. See the completeness invariant in §8.1:
whichever down-sync model is chosen, this port or its
streaming equivalent is mandatory, not optional.

## 6. Generic tables

Defined once by this package, exported via `./drizzle`,
re-exported by each product's db package; migrations are
owned per product. All tables carry `tenant_id` (tenant)
as a plain column the product migration constrains;
entity is text validated against the registry — the
kernel MUST NOT bake entity name lists into CHECK
constraints. Client- and server-generated sync ids
(mutation, entity instance, resolution, capture,
attachment, device) are UUIDv7, validated for format;
uniqueness constraints are stated per table and always
include `tenant_id` where the id is tenant-scoped.

1. **applied_mutations** — idempotency ledger. PK
   `(tenant_id, idempotency_key)`. Columns: payload hash,
   status (`in_flight` | `completed` | `failed`),
   claim lease expiry, stored per-entry result,
   entity/entityId, actor, device, created/updated
   timestamps. The lease columns are mandatory (§7.2).
   Uniqueness is exactly `(tenant_id, idempotency_key)`;
   the key is a client-generated UUIDv7, validated for
   format, and uniqueness is never scoped by user/device
   in a way that would let one tenant replay another
   tenant's operation.
2. **change_log** — the feed. Monotonic `change_id`
   (bigserial or equivalent), tenant_id, entity, entityId,
   version, op, payload (full resulting state or
   tombstone marker), origin (mutation key / online /
   promotion), created timestamp. Unique constraint on
   `(tenant_id, entity, entity_id, version)` (§7.5).
3. **tombstones** — may be a view/marker over change_log
   or its own table; either way deletion entries MUST
   be retained per §8.4 and MUST be distinguishable in
   pull responses.
4. **conflicts** — conflict records as columns, not
   schema-in-JSON: mutation key, entity, entityId,
   baseVersion, serverVersion, client patch, server
   payload snapshot, internal status (§7.5 mapping),
   resolution (mode, patch, resolver, resolved-at,
   UUIDv7 resolution idempotency key).
5. **captures** — capture lifecycle rows: capture id,
   tenant_id, entity, entityId, patch, internal status (§9), lease
   expiry, failure reason code, promoted reference
   finalised reference (product document id, exposed as
   contracts `finalisedId`), actor/device, timestamps,
   expiry deadline where the product sets one.
6. **attachments** — upload rows: attachment id, tenant_id,
   object key, declared size/type, internal status
   (§10A mapping, including internal `uploaded`),
   parent reference (entity + entityId), actor/device,
   timestamps.
7. **audit_chain** — per-tenant hash chain: `(tenant_id,
   seq)` unique, prev hash, entry hash, canonical
   payload, created timestamp (§12).
8. **devices** — present when device registration is
   enabled (§11.4): `(tenant_id, device_id)` unique,
   user binding where tenant+user identity is configured,
   first/last seen, last successful sync, sync epoch,
   revoked-at. When registration is explicitly disabled,
   no device row is authoritative and revocation MUST
   NOT be claimed.

Indexes MUST cover: feed pull by `(tenant_id, change_id)`,
latest version by `(tenant_id, entity, entity_id)`,
conflict lookup by mutation key, capture lease sweep,
attachment expiry sweep, audit verify by `(tenant_id,
seq)`.

## 7. Mutation intake

### 7.1 Batch semantics

- A batch is an ordered list, size-capped by contracts
  limits. The kernel MUST process entries sequentially
  in submission order. Entries MAY declare dependencies
  on earlier entries in the same batch using the
  contracts dependency field (§7.3); undeclared
  dependence is not inferred from entity references.
- Before any entry is processed, the kernel MUST apply
  the whole-request gates in order: authentication,
  authorisation, malformed envelope, device capability
  (§11.4), and stale-client fencing (§7.7). A gate
  failure applies no entry and burns no idempotency key.
- Otherwise the batch response is a success envelope
  with one result per entry, in order: `applied`,
  `duplicate`, `conflict`, `blocked`, or `failed`
  with a contracts reason code, classification and
  `retryable` (§15). A
  single bad entry MUST NOT fail the whole batch at the
  transport level.
- Each entry is applied in its own transaction: domain
  effect (via applier) or capture insert, change-feed
  append, conflict record, and idempotency completion
  commit or roll back together. There MUST NOT be a
  state where domain effect committed but the feed or
  the stored result did not.

### 7.2 Idempotency

- The client-generated key is the idempotency key,
  scoped by tenant: PK `(tenant_id, key)`. The same key in
  two tenants is two unrelated operations and MUST NOT
  leak stored results across tenants.
- Claim protocol: inserting the claim row and applying
  MUST be crash-safe. Either claim+apply+complete happen
  in one transaction, or the claim carries a lease
  (owner token + expiry) and a replay that finds an
  expired lease MUST reclaim and re-apply, while a
  replay that finds a live lease returns a retryable
  in-flight result. A crash at any point MUST NEVER
  leave a key permanently in-flight, and MUST NEVER
  cause the client to be told a permanent failure for a
  transient crash. This is the single hardest invariant
  in this spec; it requires a crash-injection test
  (§16).
- Payload identity: SHA-256 over canonical JSON of
  entity, entityId, op, patch, baseVersion,
  schemaVersion. Client timestamp and deviceId are
  excluded (contracts SPEC §8.2 is normative here) so a refreshed retry is the same operation.
  Same key with a different payload hash is a per-entry
  permanent failure (key reuse), never a silent apply.
- Replay of a completed key returns the stored result
  verbatim, marked `duplicate`, with no re-apply and no
  new feed entry. Replay storms (many concurrent
  identical submissions) MUST converge to exactly one
  apply; losers observe either the stored result or a
  retryable in-flight, never an error that burns the
  key.

### 7.3 Ordering and declared batch dependencies

Within a batch, order is submission order. Across
batches and devices there is no global order guarantee
beyond feed order (§8); products MUST NOT assume
cross-device causality. A failed/conflicting entry does
not roll back earlier entries in the batch.

Declared dependencies are server-enforced, not merely a
client courtesy:

- Each entry's declared dependencies MUST reference
  mutation ids earlier in the same batch; a dependency
  on a later, absent, duplicate-id, or self entry is a
  per-entry permanent validation failure for the
  dependent entry only.
- The server tracks each prerequisite outcome while
  processing the batch. If a prerequisite ends
  `conflict` or `failed` (permanent or transient), or is
  itself dependency-blocked, every transitive dependent
  MUST be refused without invoking its applier/promoter
  and without any domain, feed, capture or conflict
  effect.
- A refused dependent returns `blocked` with contracts
  code `SYNC_DEPENDENCY_BLOCKED`, classification
  `dependency-blocked`, `retryable: true`, and the blocking
  prerequisite id where contracts provides for it. This
  is not a permanent rejection: it MUST NOT be stored
  as the terminal outcome of the dependent's
  idempotency key, MUST NOT burn the key, and the same
  key MUST be reusable once the prerequisite is resolved
  or resubmitted successfully.
- Entries with no declared dependency on a failed entry
  are processed on their own merits. Client-side holding
  of dependents is an optimisation; correctness MUST NOT
  depend on it.

### 7.4 Failure classification

Classification and retryability are contracts semantics
transmitted verbatim, never re-derived locally. Every
per-entry `failed`/`blocked` result MUST carry `reasonCode`,
`classification`, and `retryable`, and the three MUST
agree with the contracts taxonomy (§15): `permanent`
implies `retryable: false`; `transient` and
`dependency-blocked` imply `retryable: true`. Transient and
dependency-blocked failures MUST NOT be stored as the
key's terminal result; the same key MUST be retryable
and able to succeed later. Permanent failures MAY be
stored, and the stored result MUST say so. The mapping
from every contracts error code to classification and
default retryability MUST be total (compile-time
exhaustive), so a new code cannot ship unclassified.
Product codes extend the taxonomy through contracts
rules and MUST declare classification and retryability;
an undeclared product code is a construction error.

### 7.5 Versioning and conflicts

- Each entity instance has a server version, starting at
  1 on create, incremented by exactly 1 per accepted
  change, assigned by the server only.
- An update/delete mutation carries `baseVersion`. It
  applies iff `baseVersion` equals the current server
  version. The check MUST be concurrency-safe: two
  concurrent mutations with the same `baseVersion` MUST
  NOT both apply. Acceptable mechanisms: unique
  constraint on `(tenant_id, entity, entity_id, version)`
  in the feed with conflict-on-violation handling, or
  row lock on the instance's latest feed row inside the
  apply transaction. Read-then-write without either is
  non-conforming.
- On mismatch, the result is `conflict` carrying the
  current server version, and a conflict record (§6.4)
  is stored in the same transaction. The domain state
  MUST NOT change.
- The descriptor `serverConcurrencyPolicy` value (contracts
  vocabulary only) decides whether and how
  `baseVersion` is checked; the server MUST implement
  each contracts value exactly and MUST NOT substitute
  client `clientReconciliationPolicy` for it. `create` with an
  existing entityId follows the contracts rule for that
  policy value: conflict, or duplicate-equivalent success
  only where contracts explicitly defines idempotent
  create for identical payloads.
- **Delete of an absent instance is `applied`, never an
  error and never a conflict.** If the instance never
  existed in this tenant, the result is `applied` with
  `serverVersion` 0 and no feed entry or tombstone is
  created (nothing was ever visible to propagate). If a
  tombstone already exists, the result is `applied` with
  the tombstone's version and no second feed entry. The
  stored idempotency result replays as `duplicate` with
  the same `serverVersion`. A delete of a present
  instance applies only under the concurrency policy
  above, appends exactly one tombstone at the next
  version, and replaying it follows the tombstone rule,
  never a second tombstone.
- Resolution (`keepMine` / `keepTheirs` / `merge` with
  patch) is itself an idempotent mutation against the
  current server version, recorded on the conflict row.
  Resolving an already-resolved conflict with the same
  resolution key returns the stored outcome; with a
  different key it fails permanently. If the instance
  moved again since the conflict, resolution MUST
  re-conflict rather than overwrite.
- Multi-device same-actor editing is a normal case, not
  an edge case: all rules above apply unchanged.
- Conflict lifecycle mapping (internal → wire, wire
  vocabulary from contracts): `open` → `open`
  (retryable only by resolution, never by resubmitting
  the same mutation); `resolved` → `resolved`
  (terminal); `superseded` → `superseded` (terminal;
  the instance moved again or a newer conflict replaced
  it, and resolution against it MUST return the
  contracts already-resolved/superseded outcome, never
  overwrite). Crash during conflict creation or
  resolution rolls back with its transaction (§7.1);
  replay of the mutation or resolution idempotency key
  returns the stored outcome. No conflict state may be
  exposed under a server-local synonym.

### 7.6 Schema version

Mutations carry `schemaVersion`. The kernel MUST accept
a configured window of versions (current and at least
one previous) and reject others with a permanent,
distinct reason code that clients can surface as
"upgrade required". Hard equality with a single version
is non-conforming. Unknown fields in the envelope MUST
be ignored; unknown entities fail per §5.1. The
accepted window and the minimum supported client
version are config, reported by the health/status
surface (§14).

### 7.7 Stale-client fencing and recovery

Retention (§8.4) and the maximum supported offline
window bound how long a client may disappear and still
push old intent. The server MUST fence stale intake;
it MUST NOT rely on clients volunteering to bootstrap.

- The server tracks, per identity key (§3, extended by
  device where registration is enabled), the last
  successful sync time and a sync epoch. Bootstrap and
  successful recovery advance the epoch; the contracts
  fence proof (epoch/checkpoint evidence) accompanies
  intake exactly as contracts defines.
- If the identity's last successful sync is older than
  the supported offline window, or the presented epoch
  is superseded, mutation intake MUST be refused as a
  whole-request contracts stale-client error
  (`SYNC_STALE_CLIENT`, retryable only after recovery)
  before any entry is processed. No entry applies, no
  idempotency key is burned, and no capture is created.
  Pull that would cross purged retention returns
  checkpoint-expired (§8.4); bootstrap remains available
  and is the recovery path.
- Replay after idempotency-retention expiry MUST NEVER
  apply twice. Because retention is at least the offline
  window (§8.4), such a replay necessarily arrives from
  a fenced stale identity or with a superseded epoch and
  is refused by this section before intake; purging a
  stored result MUST NOT reopen application.
- Fate of old pending intent: entries queued before the
  fence MUST NOT be replayed verbatim after bootstrap.
  Recovery replaces synced state first; surviving local
  intent is then revalidated against current server
  state and, if still intended, submitted as new intent
  with new UUIDv7 idempotency keys (and new
  `baseVersion` values). Intent that no longer applies
  is surfaced to the user/product as expired or
  conflicted, never silently dropped and never silently
  applied. Captures already accepted server-side follow
  §9 expiry/voiding, not this paragraph.

## 8. Down-sync: feed, pull, bootstrap

### 8.1 Completeness invariant

**Every accepted change to a synced entity, from any
origin — sync mutation, promotion, or online domain
write — MUST become visible to down-sync exactly once,
in feed order, tenant-scoped.** A feed containing only
sync-originated changes is non-conforming.

**DECISION NEEDED — down-sync model.** Options:
(a) *Change-feed primary*: online writes append to
`change_log` in-transaction via the §5.10 port; pull/
bootstrap are the read path; streaming, if present, is
an optimisation over the same feed.
(b) *Streaming primary*: a streaming service reads
domain tables directly; pull/bootstrap remain as
fallback and MUST still satisfy the invariant for
entities the streams cover, or be explicitly scoped to
a named subset with the gap documented per entity.
(c) *Feed-only, no streaming*: simplest, polling
latency accepted.
The choice, per product or globally, must be
recorded before implementation; shipping two
half-complete read paths is non-conforming under any
option.

### 8.2 Pull

- Request: checkpoint (opaque), page limit (capped,
  default 500). Response: ordered changes after the
  checkpoint, new checkpoint, `hasMore`, server time.
- Checkpoint is monotonic per tenant and MUST NOT be
  derived from wall-clock timestamps. Pull MUST return
  a consistent cut: no gaps, no duplicates across pages
  when the client advances by returned checkpoints, even
  while writes continue concurrently.
- Tombstones are returned as deletion entries. Payloads
  are full resulting state (not diffs) unless the
  registry declares a diff format per entity.
- Pull is permission-gated (`pull`) and tenant-scoped;
  a checkpoint minted for one tenant MUST NOT read
  another tenant's feed (checkpoints are validated
  against the caller's tenant, never trusted).

### 8.3 Bootstrap

- Bootstrap returns a consistent snapshot of all synced
  entities for the tenant plus the checkpoint the
  snapshot corresponds to, paged. Snapshot and
  checkpoint MUST be mutually consistent: applying the
  snapshot then pulling from its checkpoint yields
  exactly current state, with no missed or double-applied
  change.
- Bootstrap MUST be a snapshot, not a replay of feed
  history; its cost MUST NOT grow with feed length.
- Entities with descriptor `reference: true` (§5.1) are included in bootstrap
  and pull like any other entity.

### 8.4 Checkpoint expiry and retention

- Feed entries, tombstones, applied-mutation results,
  conflict records and audit entries each have a
  retention period (config). A purge job MUST actually
  run on schedule (§12.2 runner) and MUST be observable
  (last run, rows purged).
- A checkpoint older than the oldest retained feed
  entry returns the distinct checkpoint-expired error
  (HTTP 410 class), instructing bootstrap. Expiry MUST
  be based on what was actually purged, not merely on
  age: if nothing was purged, old checkpoints still
  work.
- Retention MUST be at least the maximum supported
  offline window; that window is explicit config.
  Idempotency-result and tombstone retention MUST each
  be at least the window, and stale fencing (§7.7) MUST
  refuse intake beyond it, so purging a stored result
  can never reopen double-apply. A product MUST NOT
  configure retention shorter than its declared window;
  construction MUST reject that combination.
- **DECISION NEEDED — retention periods** per table and
  maximum supported offline duration. Options are
  product policy (e.g. 90 days results / 180 days feed)
  but the purge mechanism and expiry semantics above
  are not optional.

## 9. Capture and promotion lifecycle

Applies only when capture-mode entities exist.

**DECISION NEEDED — capture generality.** Options:
(a) kernel owns the full lifecycle below for all
products; (b) kernel owns lifecycle + lease, product
owns all semantics via promoter; (c) capture is not
kernel at all and products implement it over
`direct`-mode entities. This spec assumes (b); if (c)
is chosen, §9 moves out of the kernel and captures
table with it.

- Internal → wire lifecycle mapping (wire vocabulary
  and DTO from contracts, including `finalisedId`):

  | Internal | Wire | Retryable? | Terminal? |
  | --- | --- | --- | --- |
  | `captured` | `CAPTURED` | promotion may be attempted | no |
  | `promoting` (leased) | `PROMOTING` | in-flight result is retryable; execution is not duplicated | no |
  | `promoted` | `PROMOTED`, `finalisedId` set | replay returns same `finalisedId` | yes |
  | `failed` | `FAILED` with `failureCode` + `retryable` | exactly as transmitted | only if `retryable: false` |
  | `expired` | `EXPIRED` | no | yes |
  | `rejected` (product-decided permanent refusal) | `VOIDED` | no | yes |

  No other wire status may be emitted; in particular
  internal `rejected` MUST NOT leak as a wire synonym
  for `VOIDED`, and `finalisedId` MUST be null before
  `PROMOTED` and stable thereafter. Every transition is
  recorded with actor and timestamp.
- A capture MUST NOT take domain effect, appear in the
  feed as domain state, or be visible to other devices
  as applied work, before promotion succeeds. It MAY be
  visible to its originator as pending state.
- Promotion claim is atomic with a lease (default 15
  minutes). Concurrent promotion of the same capture:
  exactly one proceeds; others receive a retryable
  in-flight result, never a second execution.
- Crash mid-promotion: after lease expiry the capture
  MUST be recoverable to `failed`/retryable via a
  recover operation, and re-promotion MUST be safe:
  product steps MUST be idempotent or carry a recovery
  marker the promoter checks before re-executing a
  step. Partial domain effects from a crashed saga MUST
  be either rolled back, completed by recovery, or
  surfaced in reconciliation (§12.2) — never invisible.
- Prechecks (eligibility gates) run before any saga
  step; a failed precheck leaves the capture untouched
  with a named reason.
- Promotion failure is data, not a transport error: the
  response carries wire status, `finalisedId`, reason
  code, classification and `retryable` per contracts. Expiry
  deadlines (where configured) are evaluated against
  server time, never client timestamps; clock skew on
  devices MUST NOT extend or shorten a deadline.
- On successful promotion, the resulting domain change
  enters the feed (§8.1) in the same transaction as the
  capture's transition to `promoted`, or, for
  multi-transaction sagas, the feed append and the
  transition are reconciled by §12.2 with a bounded,
  stated window.

## 10. Streaming read path (optional)

### 10.1 Token minting

- Tokens are asymmetric-signed JWTs (RS256 or stronger)
  with `kid`, configured audience and issuer, tenant
  claim, actor claim, short TTL (default 900s).
  Symmetric signing MUST be refused when the deployment
  is marked production.
- Minting MUST check active membership (§5.5) at mint
  time. Unconfigured streaming returns a distinct
  unavailable error so clients can fall back to pull;
  it MUST NOT mint a token that cannot work.
- Key rotation MUST be possible without downtime:
  multiple `kid`s accepted by the streamer, minting
  switches by config. Private keys arrive via config
  (§5.8), never from the environment inside the kernel.

### 10.2 Stream definitions

Product-supplied (§5.7), tenant claim first predicate,
rendered deterministically from code with a drift test
comparing rendered output to the deployed definition.
A definition MUST NOT select another tenant's rows
under any claim value, including missing/null claims —
missing claim yields zero rows, never all rows.

### 10.3 Proof

Streaming is not "supported" until compile-checked
against a live streaming instance with a tenant-only
visibility proof (§16). Until then it MUST be behind
config defaulting to off.

## 10A. Attachment lifecycle mapping

Internal → wire mapping (wire vocabulary from contracts):

| Internal | Wire | Retryable? | Terminal? |
| --- | --- | --- | --- |
| `presigned` | `PRESIGNED` | upload/confirm may proceed until expiry | no |
| `uploaded` (bytes present, not yet confirmed) | `UPLOADED` | confirm may be retried; MUST NOT re-upload | no |
| `confirmed` | `CONFIRMED` | confirm replay returns same attachment | yes |
| `failed` | `FAILED` with reason code + `retryable` | exactly as transmitted | only if `retryable: false` |
| `expired` | `EXPIRED` | no; a new presign is new intent | yes |

Internal `uploaded` is emitted as wire `UPLOADED`
exactly (contracts attachment states `PRESIGNED`,
`UPLOADED`, `CONFIRMED`, `EXPIRED`, `FAILED`; no other
wire status may be emitted), and upload alone MUST NOT link the attachment
to its parent: only confirm transitions to `confirmed`,
after size/type signature binding, object verification,
and parent existence/permission checks. Crash between
upload and confirm leaves internal `uploaded` (or
`presigned` if upload state is unknown) recoverable by
confirm retry until expiry; crash during confirm rolls
back or replays idempotently to the same confirmed
attachment, never to a second link. Presign/confirm
ids are UUIDv7; attachment uniqueness is
`(tenant_id, attachment_id)`.

## 11. Tenancy, isolation, security

### 11.1 Tenant scoping

Tenant is always the isolation boundary (§3), including
synthetic single-user tenants. Every query, insert,
update and delete in the kernel MUST be tenant-scoped.
Tenant identity comes from the authenticated context,
never from request body fields.
Cross-tenant identifiers in a request (entityId,
capture id, attachment id, conflict id, checkpoint)
MUST behave as not-found, never as forbidden-with-
existence-leak, and never return another tenant's data
or stored idempotency result.

**DECISION NEEDED — tenancy enforcement depth.**
Options: (a) service-level scoping only, with isolation
tests; (b) database row-level security with the tenant
set per transaction, requiring a driver/pooling mode
that can carry session state; (c) schema-per-tenant.
The kernel MUST be written so (b) can be enabled without
API change (tenant available on every transaction), and
the choice recorded with the tenancy decision.

### 11.2 Permissions

Checked per operation (§5.4) before state change.
Product domain permissions are checked by
applier/promoter at apply/promote time, not only at
capture time: a permission revoked between capture and
promotion MUST block promotion.

### 11.3 Payload safety

Patches are untrusted input: size-capped, parsed by the
product schema in the applier, never merged blindly
into domain rows by the kernel. Stored payloads
(conflict client patch, capture patch, feed payload)
are personal-data-bearing: retention (§8.4) and
deletion policy MUST cover them, and audit hashing MUST
NOT make deletion impossible to honour — hash inputs
are canonical payloads, so the deletion story
(redaction vs chain break vs crypto-shredding) is a
**DECISION NEEDED** item.

### 11.4 Identity scope and device capability — explicit, never implicit

Construction MUST require explicit configuration; there
are no implicit defaults for either axis:

- `identityScope`: `tenant` (identity key
  `(tenantId)`) or `tenant-user` (identity key
  `(tenantId, userId)`). The chosen key is used
  consistently for checkpoint, stale-fence and status
  state. Idempotency uniqueness remains exactly
  `(tenant_id, idempotency_key)` in both modes (§6).
- `deviceRegistration`: `disabled`, `optional`, or
  `mandatory`.
  - `disabled`: `deviceId` is advisory correlation only.
    The server MUST NOT claim device trust, registration
    or revocation, and MUST NOT reject solely for an
    unknown device.
  - `optional`: a presented `deviceId` is registered on
    first use bound to the identity key; a bound device
    presenting under a different identity key MUST be
    rejected or explicitly re-bound through a product
    flow, never silently adopted. Requests without a
    device id remain allowed and are fenced by identity
    key alone.
  - `mandatory`: push, pull, bootstrap and token mint
    MUST present a registered, non-revoked UUIDv7
    `deviceId` bound to the identity key. Missing or
    unregistered devices fail whole-request before any
    entry is processed; a revoked device fails
    whole-request with contracts code
    `SYNC_DEVICE_REVOKED`, classification `auth`,
    `retryable: false` until explicitly re-registered
    through a product flow. No entry applies and no key
    is burned by such a refusal.
- Revocation, where registration is enabled, takes
  effect immediately for push, pull, bootstrap and token
  mint, and is recorded with actor and timestamp.
  Device identity is not authentication; it never
  substitutes for actor credentials, and tenant
  isolation applies regardless of device mode.

### 11.5 Abuse bounds

Batch size, page size, attachment size/type, request
rate hooks and payload size are config-capped.
Replay storms and oversized batches MUST degrade to
per-entry or transport errors, never to unbounded work
or memory (bootstrap/pull stream page by page; no
whole-snapshot materialisation in memory).

## 12. Audit and reconciliation

### 12.1 Audit chain

Per-tenant append-only hash chain:
`hash = SHA-256(prev_hash || canonical_json(payload))`,
sequence unique per tenant. Appends MUST be serialised
per tenant (advisory lock, serialisable retry, or
single-writer queue) so concurrent appends never
collide-and-drop: an accepted mutation's audit entry is
either present or its absence is a counted, alertable
failure — best-effort-silent is non-conforming. Verify
walks the chain in bounded pages (no fixed cap that
stops verifying recent entries), detects tamper, gaps
and reordering, and reports the first bad sequence.
The chain provides tamper-evidence, not completeness;
the spec and health surface MUST say so.

### 12.2 Reconciliation

A scheduled runner (not merely a seeded job row)
executes drift checks on a configured cadence and
records each run: started/finished, findings by class,
errors. Minimum drift classes: promoted capture
without feed entry or domain reference; capture stuck
in `promoting` past lease; old `failed` captures;
audit chain verification failure; unconfirmed
attachments past TTL; tombstones/feed past retention
with purge not running; idempotency claims stuck
in-flight past lease; devices unseen past a threshold
(informational). Reconciliation is read-only by
default: it reports, and any auto-correction MUST be
per-class, opt-in, and itself audited. A runner that
has not run within its cadence is a health failure
(§14), not a silent state.

## 13. HTTP route factory

The factory mounts, under a product-chosen prefix:
submit mutations, pull, bootstrap, sync status, health,
get/resolve conflict, promote capture, recover capture,
attachment presign, attachment confirm, streaming
token, run reconciliation (admin-gated). Requirements:

- Request/response bodies are the contracts schemas,
  validated at the boundary; invalid bodies are
  transport errors with contracts codes.
- Status codes follow the contracts error map
  exhaustively. Authentication failure is whole-request
  401 and authorisation failure whole-request 403,
  before any entry is processed; neither is ever a
  per-entry result. Per-entry failures inside an
  otherwise authorised batch are data (§7.1), promotion
  failure is data (§9), and a version conflict is its
  own per-entry `conflict` status (§7.5), never folded
  into `failed`.
- Tenant and actor come from the host app's auth
  context via injected extractors; the factory MUST NOT
  parse credentials itself.
- Routes are thin: no protocol logic in handlers. Every
  behaviour above MUST be reachable through the core
  API without HTTP, for testing and non-HTTP transports.

## 14. Observability and health

- Health/status surface reports: kernel version,
  accepted schema-version window, down-sync model in
  effect, streaming configured or not, last
  reconciliation run and finding counts, last purge
  run, oldest retained feed entry age, stuck in-flight
  claim count, stuck promoting count. It MUST NOT leak
  tenant data to unauthenticated callers; detailed
  status is permission-gated, liveness is not.
- Metrics (counters/histograms, product-exported):
  mutations by result class, conflicts opened/resolved,
  pull pages and checkpoint age, bootstrap count,
  promotion outcomes, attachment confirm failures,
  audit append failures, purge rows. Silent per-device
  breakage MUST be detectable server-side: status
  includes per-tenant last successful push/pull
  aggregates.
- Logs are structured, carry tenant/actor/device/
  mutation-key correlation ids, and MUST NOT contain
  patch payloads or tokens.

## 15. Errors

All failures use contracts error codes; the kernel MUST
NOT invent stringly-typed errors or local synonyms.
Each code has exactly the contracts HTTP status,
classification, default `retryable`, and message key;
message catalogues are product-owned. The server
transmits classification and `retryable` per contracts
semantics (§7.4) on every per-entry failure and on
whole-request errors where contracts defines them, so
clients decide retry vs surface-to-user without parsing
prose. Authentication (401) and authorisation (403) are
whole-request; `SYNC_DEVICE_REVOKED` is whole-request
403, permanent, `retryable: false` until
re-registration; dependency-blocked is per-entry,
classification `dependency-blocked`, `retryable: true`, key not
burned (§7.3); version conflict is per-entry status
`conflict` with its contracts code, not `failed`. New
kernel behaviour that can fail MUST add its code to
contracts first.

## 16. Conformance and proof criteria

An implementation is conforming only when all of the
following are demonstrated by automated tests against
real infrastructure, not fakes alone:

1. **Crash-injection idempotency**: kill between claim
   and complete, and between apply and response; replay
   converges to exactly one apply, key never burned
   (§7.2).
2. **Concurrency**: parallel same-`baseVersion` updates
   (exactly one applies), parallel identical submissions
   (exactly one applies), parallel promotion (exactly
   one executes), parallel audit appends (none dropped).
3. **Isolation**: cross-tenant probes on every entry
   point including stored-result replay, checkpoint,
   conflict, capture, attachment and token paths return
   not-found and leak nothing.
4. **Down-sync completeness**: an online domain write
   (not via sync) appears in pull/bootstrap or stream
   per the chosen model (§8.1); bootstrap+pull
   consistency under concurrent writes.
5. **Real database**: atomicity and isolation suites run
   against the real database engine with real
   transactions and rollback; fake-repository suites are
   additional, never sufficient.
6. **Real object storage**: presign → upload → confirm
   against a real S3-compatible endpoint, including
   size/type signature binding: an upload exceeding the
   declared size or differing in type MUST be rejected
   by signature or confirm, and confirm MUST NOT skip
   checks when the store omits metadata — missing
   metadata is a failure, not a pass. Parent reference
   existence and permission are checked at confirm.
   Content sniffing/malware policy is product config,
   stated explicitly even if "none".
7. **Streaming proof** (if enabled): definitions
   compile on a live instance; tenant A token sees zero
   tenant B rows; missing claim sees zero rows; revoked
   member cannot mint.
8. **Retention/expiry**: purge runs, old checkpoint gets
   the expiry error and bootstraps successfully,
   unpurged old checkpoint still pulls.
9. **Reconciliation**: runner executes on schedule in a
   test deployment and detects seeded drift of each
   class in §12.2.
10. **Boundary**: import-boundary test proves no client,
    product or domain imports; export-surface snapshot
    pins the public API.
11. **Canonical descriptor + dependencies**: the shared
    registry example fixture is accepted identically by
    contracts, client and server; declared-dependency
    batches refuse transitive dependents of a failed
    prerequisite with `SYNC_DEPENDENCY_BLOCKED`, burn no
    key, and succeed on resubmission after the
    prerequisite resolves.
12. **Scope/device/stale fencing**: tenant-only and
    tenant+user identity keys never merge; each device
    mode (`disabled`/`optional`/`mandatory`) behaves as
    configured, revoked devices fail with
    `SYNC_DEVICE_REVOKED` applying nothing; stale
    identities are fenced before intake, replay after
    retention expiry never applies twice, and old
    pending intent follows §7.7 recovery.
13. **Lifecycle + delete-absent**: capture, attachment
    and conflict internal states expose only contracts
    wire vocabulary (`VOIDED`, `finalisedId`, no wire
    `uploaded`/`rejected`); delete of a never-existing
    and of an already-tombstoned instance returns
    `applied` with §7.5 version/feed/replay semantics
    and creates no spurious tombstone.

Until 1–6 pass, the package MUST be described as a
documented design with unit tests, not as production
sync.

## 17. Open decisions summary

- **DECISION NEEDED** down-sync model (§8.1): feed
  primary / streaming primary / feed-only.
- **DECISION NEEDED** tenancy enforcement depth
  (§11.1): service-level / RLS / schema-per-tenant.
- **DECISION NEEDED** retention periods and maximum
  offline duration (§8.4).
- **DECISION NEEDED** capture generality (§9): kernel
  lifecycle / lifecycle+product semantics / no kernel
  capture.
- **DECISION NEEDED** personal-data deletion vs audit
  chain and stored payloads (§11.3).
- **DECISION NEEDED** conflict defaults within the
  contracts `serverConcurrencyPolicy` values (§5.1) and
  whether merge resolution is kernel-supported or
  product-only. Policy field names and values themselves
  are contracts-owned and are not open here.

## 18. Genericity requirements

18.1 The kernel MUST serve any application shape: web,
desktop, mobile, server-to-server, single-user
personal, guest/pre-account, and multi-user shared-data
apps; append-only and mutable entities; small and large
payloads within contracts limits. Tenant is always the
isolation boundary and may be a synthetic single-user
tenant (§3); user and device scope are explicit
configuration (§11.4), never implicit;
capture/promotion is an optional adapter policy, never
presumed by intake, feed, or conflict handling.

18.2 No framework or runtime lock-in beyond declared
ports: storage/ORM, router, identity/auth, clock, id
generation, attachment object storage and streaming
service sit behind adapter ports or are explicitly
justified in the adapter contract. The kernel MUST NOT
import a product framework or a specific cloud SDK.

18.3 Examples use abstract entities only (record,
document, item). No example may presume a product
domain, financial posting, or a conflict policy.
