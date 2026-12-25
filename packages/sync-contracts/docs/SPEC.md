# @avuny/sync-contracts — Specification

Status: draft for review. No implementation exists yet.
Normative language: MUST / MUST NOT / SHOULD / MAY are
requirements, recommendations, and options respectively.
Every normative statement in this document is testable;
section 15 lists the conformance tests that prove them.

## 1. Purpose

This package is the single wire contract for offline-first
synchronisation between a client that works without a
network and a server that is authoritative. It defines
the shapes that cross the wire — mutation envelope, batch
semantics, per-entry results, pull, bootstrap, conflict,
attachment, capture lifecycle, health, status, and stream
token — plus the generic error taxonomy and the versioning
policy. Client and server implementations MUST validate
against these schemas at their boundary; neither may
hand-duplicate a shape defined here.

The protocol is server-authoritative: the client records
intent durably and replays it; the server validates,
recomputes anything derivable, and is the only writer of
record. Client-supplied derived values MUST NOT be
trusted by a conforming server.

## 2. Scope and non-scope

In scope:

- Wire schemas and their field-level constraints.
- The entity registry model (section 5).
- Batch, ordering, idempotency, and replay semantics
  (sections 6–8).
- Change feed, checkpoint, and bootstrap semantics
  (section 9).
- Conflict representation and resolution (section 10).
- Attachment presign/confirm contract (section 11).
- Capture lifecycle contract (section 12).
- Error taxonomy, HTTP mapping, message keys (section 13).
- Limits (section 14), versioning (section 16), security
  requirements on the contract surface (section 17).

Out of scope:

- Storage, transport implementation, UI, and scheduling.
- Any product's entity definitions, patch schemas,
  permission catalogues, or locale message catalogues.
  Products supply those through the registry (section 5)
  and their own contracts.
- Conflict policy per entity (which fields merge, which
  require a human). The contract carries the mechanism;
  policy is product configuration.
- Real-time streaming internals. The contract defines
  only the token response shape (section 12.4).

## 3. Terminology

- **Tenant**: the isolation boundary. Every record,
  mutation, change, and attachment belongs to exactly one
  tenant. The contract never carries tenant identity in a
  request body (section 17.1).
- **Entity**: a named record type, e.g. `record-a`.
  Entity names are registry entries, never a closed enum
  in this package.
- **Mutation**: one client intent: create, update, or
  delete one entity instance, identified by an
  idempotency key.
- **Patch**: the opaque, product-defined payload of a
  mutation. This package constrains its envelope, never
  its domain fields.
- **Capture**: a durable server-side record of a client
  intent that is accepted but not yet finalised into the
  authoritative record. Finalisation is called
  **promotion**.
- **Checkpoint**: an opaque, monotonic position in the
  tenant's change feed. Clients MUST NOT parse it.
- **Change**: one feed entry: an upsert or a tombstone
  delete of one entity instance at one version.
- **Version**: a per-instance, server-assigned,
  monotonically increasing integer. `baseVersion` is the
  version the client last saw.
- **Device**: a client installation, identified by a
  client-generated id. Device identity is asserted, not
  authenticated, by this contract (section 17.4).

## 4. Dependency rule

4.1 This package MUST import only a schema-validation
library (zod-like) and nothing else at runtime: no HTTP
framework, no database driver, no platform SDK, no
product package. A conformance test MUST fail the build
on any other runtime import.

4.2 The package MUST be importable in a mobile bundle, a
browser bundle, and a server process without resolving
any dependency beyond 4.1.

4.3 Exported surface MUST be snapshot-tested. Adding,
removing, or renaming an export is a reviewed change
(section 16.4).

## 5. Entity registry model

5.1 An entity name is a string matching
`^[a-z][a-z0-9_]{0,63}$`. This package MUST NOT enumerate
entity names.

5.2 Each product MUST supply a registry: a map from
entity name to a descriptor with at least:

| Field | Meaning |
| --- | --- |
| `writable` | clients may mutate it via section 6 |
| `mode` | `direct` (apply immediately) or `capture` (accept, promote later) |
| `patchSchema` | product schema validating the patch per op |
| `reference` | server-owned, read-only to clients |
| `conflictPolicy` | `version` (409 on stale base) or product-defined |

5.3 A mutation naming an entity absent from the registry
MUST fail per-entry with `SYNC_UNSUPPORTED_ENTITY`. A
mutation naming a registered non-writable entity MUST
fail per-entry with `SYNC_ENTITY_NOT_WRITABLE`. Neither
may be silently dropped, and neither may fail the batch.

5.4 Registry descriptors are configuration, not wire
data: they MUST NOT be required in any request or
response shape. A client learns writability from its own
registry copy; the server's registry is authoritative on
disagreement, expressed through 5.3 errors.

5.5 Renaming or removing a registry entity is a breaking
change for deployed clients (section 16). Adding an
entity is additive.

## 6. Mutation envelope

One mutation is an object with exactly these contract
fields; unknown fields are handled by section 16.3.

| Field | Type | Rule |
| --- | --- | --- |
| `id` | UUID string | client-generated; IS the idempotency key |
| `entity` | entity name (5.1) | registry-validated server-side |
| `entityId` | UUID string | client-generated instance id |
| `op` | `create` \| `update` \| `delete` | |
| `patch` | JSON object | opaque here; product schema per 5.2 |
| `baseVersion` | integer ≥ 0, optional | required for `update`/`delete` on `version` policy; absent or 0 for `create` |
| `schemaVersion` | integer ≥ 1 | protocol version (section 16) |
| `deviceId` | UUID string, optional | asserted device identity |
| `clientTimestamp` | ISO-8601 datetime, optional | advisory only (section 8.5) |

6.1 `id` MUST be unique per intended operation within a
tenant. Reusing an `id` for a different operation is a
client bug and MUST surface as
`SYNC_IDEMPOTENCY_CONFLICT` (section 8.2), never as a
second apply.

6.2 `patch` MUST be a JSON object (not array, not null,
not scalar) even for `delete`, where it MAY be empty.
Patch size limits are in section 14.

6.3 For `create`, `entityId` is the client's chosen
instance id. The server MAY assign a different canonical
id; when it does, the result MUST carry the mapping
(section 7.2) and the client MUST remap local references
before dependent mutations are sent.

6.4 A mutation MUST NOT carry tenant identity, user
identity, permissions, or derived totals as authoritative
fields. Servers MUST ignore or reject such fields per
section 16.3 and MUST recompute derived values.

## 7. Batch semantics and per-entry results

7.1 A push request is `{ mutations: [...] }` with
1..100 entries (section 14). Entries are processed
sequentially in array order. Ordering is semantic:
dependents MUST be sent after their prerequisites, in
the same or a later batch.

7.2 A well-formed, authenticated, authorised batch MUST
return HTTP 200 with exactly one result per entry, in
request order, even when some entries fail. Whole-batch
HTTP errors are reserved for authentication, authorisation,
malformed envelope, and limit violations (section 13.3).

Each result:

| Field | Rule |
| --- | --- |
| `id` | echoes the mutation `id` |
| `status` | `applied` \| `duplicate` \| `conflict` \| `failed` |
| `serverVersion` | present on `applied`/`duplicate`/`conflict` |
| `serverEntity` | optional `{ entity, id, clientEntityId?, status? }` id mapping / capture state |
| `reasonCode` | present on `conflict`/`failed`; a code from section 13 or a product code |
| `reason` | optional human-readable message; clients MUST NOT parse it |
| `retryable` | boolean, present on `failed` (section 8.4) |

7.3 `duplicate` means this exact operation was already
applied; it is success, and `serverVersion`/`serverEntity`
MUST equal the original outcome.

7.4 `conflict` means `baseVersion` did not match the
server version. The server MUST retain enough state for
section 10 retrieval. A conflict is not retryable as-is.

7.5 Partial failure is normal: entries before and after a
failed entry are processed on their own merits, except
that a server MUST NOT apply an entry whose prerequisite
in the same batch failed if the product registry declares
the dependency. Clients SHOULD stop draining dependents
of a failed/conflicted head entry until it is resolved.

7.6 A batch containing the same `id` twice MUST apply it
at most once; the second occurrence returns `duplicate`
or the stored outcome.

## 8. Idempotency, replay, and error permanence

8.1 The idempotency scope is (tenant, `id`). The same
`id` in two tenants is two operations.

8.2 Same `id`, same payload hash: return the stored
outcome as `duplicate` (or the stored failure, 8.4).
Same `id`, different payload hash: per-entry `failed`
with `SYNC_IDEMPOTENCY_CONFLICT`, `retryable: false`.
The payload hash MUST cover entity, entityId, op, patch,
baseVersion, and schemaVersion. It MUST exclude
`clientTimestamp` and `deviceId`, so a refreshed retry
from a reinstalled client is still the same operation.

8.3 Crash safety: if the server crashes after applying
but before responding, a replay MUST return `duplicate`
with the original outcome, never apply twice and never
fail permanently. If the server crashes before applying,
a replay MUST apply exactly once. An in-flight claim
MUST carry a lease; a replay arriving while a live lease
holds MAY return `failed` with
`SYNC_IDEMPOTENCY_IN_FLIGHT`, `retryable: true`, and a
`retryAfterMs` hint. A replay arriving after lease
expiry MUST reclaim and proceed. `IN_FLIGHT` MUST NEVER
be a terminal stored outcome.

8.4 Error permanence is explicit, never implied:
`retryable: true` means the client keeps the entry and
retries with the same `id`; `retryable: false` means the
entry is terminally failed and retry requires a new
intent with a new `id`. Transient server faults
(dependency down, timeout, lease contention) MUST be
`retryable: true` and MUST NOT be stored as the terminal
outcome of the key. Deterministic rejections (validation,
unsupported entity, version conflict) are terminal for
that `id`.

8.5 Clock skew: `clientTimestamp` MUST NOT decide
acceptance, ordering, expiry, or conflict outcome.
Any time-based rule (capture expiry, lease) MUST be
evaluated on server time. Responses that carry
`serverTime` exist so clients can display skew; clients
MUST NOT use local time to pre-fail an entry the server
would accept, except as a product-declared local policy
that still surfaces the entry as failed-visible, never
silently dropped.

8.6 Retention: idempotency outcomes MUST be retained at
least as long as the maximum supported offline window
(section 14). After retention, a replay is a new
operation; clients older than the window MUST bootstrap
(section 9.4) instead of replaying.

## 9. Change feed, pull, and bootstrap

9.1 The feed is a per-tenant, append-only sequence of
changes with a monotonic checkpoint. Every authoritative
write — whether it arrived via sync or via any other
server path — MUST append its change in the same
transaction as the write. A feed that only contains
sync-originated writes is non-conforming.

9.2 Pull request: `{ checkpoint?, limit?, deviceId? }`.
`limit` defaults to 500, maximum 500. Omitting
`checkpoint` means from the beginning of retention.

9.3 Pull response: `{ changes, checkpoint, hasMore,
serverTime }`. Each change is
`{ entity, id, op: upsert|delete, data?, version }`:
`data` is the full current representation for `upsert`
(never a diff), absent for `delete` (tombstone).
`checkpoint` is the position after the last returned
change; when `hasMore` is true the client MUST pull
again with that checkpoint before considering itself
caught up. Changes within a page are in feed order.
A change for an entity absent from the client's registry
is governed by section 16.3, never silently skipped
while advancing the checkpoint past it without a record.

9.4 Bootstrap is a snapshot, not a feed replay: it
returns current state for every in-scope entity instance
as `upsert` changes, paged by an opaque cursor, plus
`counts` per entity, `pendingCount`, `schemaVersion`,
`serverTime`, and the checkpoint the snapshot is
consistent with. Bootstrap MUST NOT return 410. A client
that bootstraps MUST replace synced state atomically per
its own contract and MUST NOT discard unpushed local
intent.

9.5 Checkpoint expiry: when a checkpoint predates
retention, pull MUST return HTTP 410 with
`SYNC_CHECKPOINT_EXPIRED` as a whole-request error (not
a 200 body), and the client MUST bootstrap. A checkpoint
that is malformed or from another tenant MUST return
`SYNC_CHECKPOINT_INVALID` and MUST NOT leak whether the
other tenant exists. Expiry MUST be decided by actual
purged position, not by the age of the oldest retained
row when nothing was purged.

9.6 Tombstones MUST be retained at least as long as the
maximum supported offline window. Deleting an instance
that never existed server-side is `applied` (idempotent
delete), not an error.

## 10. Conflicts

10.1 `GET conflict by mutation id` returns
`{ mutationId, entity, entityId, baseVersion,
serverVersion, serverData, clientPatch, changedFields,
reasonCode, status: open|resolved }`. `changedFields` is
the top-level keys whose client value differs from the
server representation. Nested diffing is product policy.

10.2 Resolution request:
`{ resolutionId, resolution, patch? }` where
`resolution` is `keepMine` | `keepTheirs` | `merge`;
`merge` REQUIRES `patch`. `resolutionId` is a fresh
client UUID and is the idempotency key of the
resolution: replay returns the stored outcome with
status `duplicate`.

10.3 `keepMine` re-applies the stored client patch at
the current server version; `keepTheirs` writes nothing;
`merge` applies `patch` over the stored client patch at
the current server version. If the server version moved
again before resolution, the resolution MUST return a
fresh `conflict` outcome, not overwrite. Resolving an
already-resolved conflict with a new `resolutionId`
MUST fail with `SYNC_CONFLICT_ALREADY_RESOLVED`.

10.4 The stored client patch is personal data: retention
and deletion follow section 17.5.

## 11. Attachments

11.1 Presign request:
`{ fileName, contentType, sizeBytes, entity?, entityId? }`.
The server chooses the object key; clients MUST NOT
supply a storage path. Response:
`{ attachmentId, uploadUrl, key, expiresAt, maxBytes,
requiredHeaders }`. The signed upload MUST bind content
type and maximum size, so an upload violating either
fails at storage, not only at confirm.

11.2 Confirm request:
`{ parentEntity, parentEntityId, contentType?,
sizeBytes? }`. The server MUST verify the stored object
exists, is unexpired, and matches presigned size/type;
mismatch fails with `SYNC_ATTACHMENT_MISMATCH` and MUST
NOT link. Confirm MUST verify the parent exists and the
caller may attach to it. Confirm is idempotent: replay
returns the same confirmed attachment.

11.3 Attachment DTO:
`{ id, key, fileName, contentType, sizeBytes, status:
PRESIGNED|CONFIRMED|EXPIRED|FAILED, parentEntity,
parentEntityId, expiresAt, confirmedAt, createdAt,
updatedAt }`. It MUST NOT carry tenant identity beyond
what the caller already knows.

11.4 Allowed content types and maximum size are product
configuration expressed through section 14 defaults;
the contract requires an allowlist, never `*/*`.

## 12. Capture lifecycle, status, health, stream token

12.1 Capture DTO:
`{ id, entity, entityId, status, payload, expiresAt,
finalisedId, failureCode, leaseExpiresAt, createdAt,
updatedAt }` with status
`CAPTURED|PROMOTING|PROMOTED|FAILED|EXPIRED|VOIDED`.
`payload` is the stored patch. `finalisedId` is null
until `PROMOTED`.

12.2 Promote: no request body; the capture is the
request. Response carries capture id, entity, status,
`finalisedId`, and on failure `reasonCode` + `retryable`.
Promotion failure is data (HTTP 200), not a transport
error. Replaying promotion of a `PROMOTED` capture MUST
return the same `finalisedId` and MUST NOT finalise
twice. Concurrent promotion: exactly one caller wins a
lease; others receive `SYNC_PROMOTION_IN_FLIGHT`,
`retryable: true`. A crashed promotion MUST be
recoverable after lease expiry via an explicit recover
operation returning the capture to a retryable state;
a live lease MUST refuse recovery.

12.3 Status response:
`{ deviceId, lastCheckpoint, lastSyncAt, pendingCount,
schemaVersion, serverTime, minSupportedSchemaVersion }`.
Health response:
`{ serverTime, capturesByStatus, stalePromotingCount,
pendingCount, failedCount, unconfirmedAttachmentCount,
lastSyncPerDevice[], lastReconciliation, auditChainOk }`.
Health MUST NOT expose other tenants' data or counts.

12.4 Stream token response:
`{ token, expiresAt, endpoint, streams[] }`. The token
MUST be short-lived, audience-bound, and carry the
tenant claim the stream layer filters on. When streaming
is unconfigured, the endpoint MUST fail with
`SYNC_STREAM_NOT_CONFIGURED` (503) and clients MUST fall
back to pull; streaming is an addition, never a
requirement for correctness.

## 13. Error taxonomy

13.1 Codes are stable strings, never reused with a new
meaning. Each code has exactly one HTTP status, one
message key `sync:errors.<CODE>`, and a default
retryability. This package ships codes and keys only;
message catalogues are product-owned.

13.2 Generic codes (product codes extend, never shadow):

| Code | HTTP | Retryable |
| --- | --- | --- |
| SYNC_VALIDATION_FAILED | 422 | false |
| SYNC_UNSUPPORTED_ENTITY | 422 | false |
| SYNC_ENTITY_NOT_WRITABLE | 422 | false |
| SYNC_ENTITY_NOT_FOUND | 404 | false |
| SYNC_UNSUPPORTED_SCHEMA_VERSION | 422 | false |
| SYNC_IDEMPOTENCY_CONFLICT | 422 | false |
| SYNC_IDEMPOTENCY_IN_FLIGHT | 409 | true |
| SYNC_VERSION_CONFLICT | 409 | false |
| SYNC_CONFLICT_NOT_FOUND | 404 | false |
| SYNC_CONFLICT_ALREADY_RESOLVED | 409 | false |
| SYNC_CHECKPOINT_EXPIRED | 410 | false (bootstrap) |
| SYNC_CHECKPOINT_INVALID | 422 | false |
| SYNC_CAPTURE_NOT_FOUND | 404 | false |
| SYNC_CAPTURE_EXPIRED | 422 | false |
| SYNC_PROMOTION_FAILED | 200* | per-entry |
| SYNC_PROMOTION_IN_FLIGHT | 409 | true |
| SYNC_PROMOTION_ALREADY_PROMOTED | 200* | duplicate |
| SYNC_PROMOTION_UNSUPPORTED | 422 | false |
| SYNC_ATTACHMENT_NOT_CONFIGURED | 503 | true |
| SYNC_ATTACHMENT_TOO_LARGE | 413 | false |
| SYNC_ATTACHMENT_TYPE_NOT_ALLOWED | 422 | false |
| SYNC_ATTACHMENT_NOT_FOUND | 404 | false |
| SYNC_ATTACHMENT_EXPIRED | 410 | false |
| SYNC_ATTACHMENT_MISMATCH | 422 | false |
| SYNC_ATTACHMENT_UNVERIFIED | 422 | true |
| SYNC_STREAM_NOT_CONFIGURED | 503 | true (fall back) |
| SYNC_MODULE_DISABLED | 503 | true |
| SYNC_RATE_LIMITED | 429 | true, with retryAfterMs |
| SYNC_INTERNAL | 500 | true |

`*` promotion outcomes are per-capture data (12.2).

13.3 Whole-request errors (auth 401, authorisation 403,
malformed envelope 400, batch too large 413, checkpoint
410) use the same code shape:
`{ code, messageKey, retryable, retryAfterMs? }`.
Per-entry errors use `reasonCode` + `retryable` (7.2).
A client MUST be able to distinguish auth failure from
offline/transient failure from the response alone.

13.4 Adding a code is additive. Changing a code's HTTP
status or retryability is breaking (section 16).

## 14. Limits

Defaults; products MAY tighten, MUST NOT loosen beyond
the ceiling without a spec change.

| Limit | Default | Ceiling |
| --- | --- | --- |
| Mutations per batch | 100 | 100 |
| Patch size per mutation | 256 KiB | 1 MiB |
| Batch body size | 4 MiB | 8 MiB |
| Pull/bootstrap page | 500 | 500 |
| Attachment size | 10 MiB | product-set |
| Presign TTL | 900 s | 900 s |
| Promotion lease | 900 s | 900 s |
| Idempotency retention | 90 days | ≥ offline window |
| Tombstone retention | 90 days | ≥ offline window |
| Max supported offline window | 90 days | declared per product |

14.1 Exceeding a per-entry limit fails that entry
(`SYNC_VALIDATION_FAILED` or 413 code), never truncates
silently. Exceeding a whole-request limit fails the
request before any entry is applied.

14.2 Every limit a client can hit MUST be discoverable
from this section or the status response; no hidden
limits that manifest as generic 500s.

## 15. Conformance tests

A consumer claiming conformance MUST pass, at minimum:

1. Import-boundary: only schema library imported (4.1).
2. Export-surface snapshot matches the reviewed surface.
3. Envelope: each field constraint in section 6 accepts
   boundary values and rejects violations.
4. Registry: unknown entity and non-writable entity
   fail per-entry with the codes in 5.3; batch survives.
5. Batch: 0 and 101 entries rejected whole-request;
   mixed applied/failed/conflict batch returns 200 with
   ordered results (7.2).
6. Replay: same id + same payload → duplicate, one
   apply; same id + different payload →
   SYNC_IDEMPOTENCY_CONFLICT; refreshed clientTimestamp
   still duplicate (8.2).
7. Crash: kill between apply and response → replay is
   duplicate; kill before apply → replay applies once;
   expired in-flight lease is reclaimable, IN_FLIGHT is
   never terminal (8.3).
8. Permanence: transient fault is retryable and does not
   burn the key; deterministic rejection is terminal
   (8.4).
9. Feed completeness: a write through a non-sync server
   path appears in pull (9.1).
10. Pull paging: >500 changes require hasMore looping;
    checkpoint only advances past applied pages (9.3).
11. Expiry: purged checkpoint → 410 whole-request;
    foreign/malformed checkpoint → INVALID without leak
    (9.5). Bootstrap never 410s and is snapshot-consistent
    (9.4).
12. Conflict: stale base → conflict with retrievable
    client patch; keepMine/keepTheirs/merge semantics;
    resolution replay duplicate; double-resolve refused;
    version moved again → fresh conflict (10.3).
13. Attachments: oversize/wrong-type upload fails at
    storage binding or confirm mismatch, never links;
    confirm replay idempotent; parent permission checked
    (11.2).
14. Capture: promote replay returns same finalisedId;
    concurrent promote has one winner; stale lease
    recoverable, live lease refuses (12.2).
15. Versioning: previous schemaVersion inside the window
    accepted; below minimum refused with
    SYNC_UNSUPPORTED_SCHEMA_VERSION; unknown fields and
    unknown entities behave per 16.3.
16. Tenancy: same mutation id in two tenants is
    independent; no response shape carries another
    tenant's data (8.1, 12.3, 17.1).
17. Clock skew: clientTimestamp ±30 days does not change
    acceptance or expiry outcomes (8.5).
18. Limits: each section-14 limit enforced at its
    boundary with the specified error shape.

## 16. Versioning and compatibility

16.1 `schemaVersion` is the wire protocol version, an
integer. Servers MUST accept a window of versions, not
exact equality: current N and at least N-1. The window
length is DECISION NEEDED D3. Status response declares
`schemaVersion` and `minSupportedSchemaVersion` so a
client can detect a forced upgrade before pushing.

16.2 Below-minimum `schemaVersion` fails per-entry with
`SYNC_UNSUPPORTED_SCHEMA_VERSION`, `retryable: false`,
and MUST NOT be stored as a terminal outcome that burns
the idempotency key for a later upgraded client.

16.3 Unknown fields: servers MUST ignore unknown
envelope fields within a supported version (additive
evolution) and MUST NOT echo them into stored payloads
used for hashing. Unknown entities in pull: the client
MUST record them as skipped-with-checkpoint-held or
dead-lettered with a visible metric; silently advancing
past unapplied data is non-conforming. Unknown enum
values in responses MUST be treated as a contract
violation by the receiver, surfaced, never coerced.

16.4 Additive changes: new optional fields, new error
codes, new entities, new endpoints. Breaking changes:
removing/renaming fields or codes, changing types,
HTTP status, retryability, ordering, or idempotency
semantics, tightening limits below section 14 defaults.
Breaking changes require a schemaVersion increment and
a window where both versions work.

16.5 Patch schemas evolve per product under the same
rules; a product MUST NOT make a previously valid patch
invalid within the supported window.

## 17. Security requirements

17.1 Tenant identity comes from authentication and
routing, never from a request body field. Any body field
claiming tenant/user identity MUST be ignored or
rejected, and MUST NOT influence authorisation.

17.2 Every operation requires an explicit permission
(push, pull, read, promote, attach) checked server-side
per request, plus delegated product permissions at
apply/promote time. Authorisation failure is 403
whole-request, distinguishable from per-entry failure.

17.3 Object keys, upload URLs, and stream tokens are
server-chosen, tenant-scoped, short-lived, and bound to
their purpose (11.1, 12.4). Clients MUST NOT be able to
address another tenant's objects by constructing a key.

17.4 Device identity is asserted. Products that need
device trust MUST add registration/revocation outside
this contract; until then, a valid session from any
device id syncs, and that limitation MUST be documented
by the product, not hidden.

17.5 Stored patches, client patches in conflicts, and
tombstones are personal-data-bearing. Retention limits
(section 14) MUST be enforced by purge, and a deletion
request MUST have a defined effect on stored payloads
and tombstones that does not break other clients'
checkpoints silently. The exact deletion semantics are
DECISION NEEDED D4.

17.6 Error responses MUST NOT leak existence of other
tenants' records, internal paths, or stack detail.
`reason` is for humans; `reasonCode` is the contract.

## 18. Decisions needed

- **D1 — Down-sync primary model.** Options: (a) change
  feed primary, streaming optional acceleration;
  (b) streaming primary, feed as fallback/bootstrap.
  This spec is written so (a) conforms today; choosing
  (b) requires amending 9.1/9.4 and proving stream
  completeness. Owner: Khaled + coordinator.
- **D2 — Tenancy shape.** Options: (a) tenant id is an
  opaque string in routing/auth only, never in shapes;
  (b) tenant id also echoed in status/health for client
  assertion. Affects 12.3 and client switch guards.
  Owner: Khaled + coordinator.
- **D3 — Version window length.** Options: N-1 only,
  N-2, or time-based (e.g. 180 days). Must cover the
  slowest supported client upgrade path. Owner: Khaled.
- **D4 — Deletion semantics** for stored patches,
  conflict payloads, and tombstones vs checkpoint
  integrity (17.5). Owner: Khaled.
- **D5 — Capture in core contract vs product extension.**
  Options: (a) capture lifecycle stays generic (12.1);
  (b) capture moves to a product extension contract and
  core keeps only direct apply. Affects every consumer
  that never captures. Owner: Khaled + coordinator.

## 19. Genericity requirements

19.1 These contracts MUST serve any application shape:
web, desktop, mobile, server-to-server, single-user
personal, guest/pre-account, and multi-user shared-data
apps; append-only and mutable entities; small and large
payloads within section 14 limits. No shape may assume
a tenant, a user account, a device, or a capture/
promotion policy exists: tenant, user and device are
optional scope identifiers, and capture shapes are an
optional extension (D5), never required for direct
apply.

19.2 Examples use abstract entities only (record,
document, item). No example may presume a product
domain, financial posting, or a conflict policy;
conflict policy is a product choice declared per entity
in the registry.

19.3 The package MUST NOT lock consumers to a framework
or runtime: schema library is the only dependency, and
transport, storage, identity, clock and id generation
never appear in these shapes except as opaque values.
