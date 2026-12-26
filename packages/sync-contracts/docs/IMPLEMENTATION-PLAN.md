# @avuny/sync-contracts — Implementation plan

This plan MAY know the source: `avuny/books` at pinned
commit `a5915c8fb0df00975483138aba51c1e7e4ea9025`,
`packages/contracts/src/sync/` (constants.ts 169 lines,
schemas.ts 627, errors.ts 39, locales/, tests) plus the
server error map in
`apps/server/src/api/modules/sync/sync.errors.ts`.
All file:line evidence below is against that pinned
commit; re-pin explicitly when evidence is refreshed,
never silently. Evidence: sync-analysis slices 02/03,
reviewer challenge 04, and the accepted Codex review
cure on PR #180 (2026-12-25), which made this package
the actual authority: one canonical definition, one wire
vocabulary, one conformance baseline. Client/server
extend, never redefine. The SPEC.md beside this file
is pure and must stay that way; this plan is where
provenance lives. Decision owners: Khaled + coordinator
013 for SPEC D1-D6 unless a phase says otherwise.

Progress counts at cure: 55 checkboxes, 4 checked, 51 open (see PROGRESS.md).

Classification per part: COPY (take as-is), ENHANCE
(take and generalise), FIX (take only with the named
correction), DELETE (do not migrate), ADD (new, no
source equivalent).

## 1. Part-by-part mapping

### COPY

| Part | Source | Notes |
| --- | --- | --- |
| Mutation envelope fields | schemas.ts:48-59 | id/entity/entityId/op/patch/baseVersion/schemaVersion/deviceId/clientTimestamp; entity type changes under ENHANCE |
| Batch shape, per-entry results, always-200 | schemas.ts:61-100 | add `retryable`, `classification`, `blocked` status (ADD) |
| Pull query/response, change shape | schemas.ts:244-276 | checkpoint opaque, limit 500 |
| Bootstrap query/response + counts | schemas.ts:357-393 | semantics change under FIX (snapshot) |
| Conflict DTO + resolve request/response | schemas.ts:395-439 | keepMine/keepTheirs/merge, resolutionId idempotency |
| Presign/confirm/attachment DTO shapes | schemas.ts:454-530 | binding changes under FIX |
| Capture DTO + promote/recover responses | schemas.ts:297-343, 541-551 | field renames to generic (finalisedId) |
| Status/health/token response shapes | schemas.ts:278-295, 578-625 | tenant echo is SPEC D2 |
| Status enum seeds | constants.ts:46-55, 63-72, 130-136 | canonical lifecycle tables in SPEC 10.1/11.3/12.1 govern; source enums are input only |
| Limits: batch 100, page 500, presign/lease 900s, retention 90d | constants.ts:75-90, 114-127 | become SPEC section 14 defaults |
| Error-code-as-const-object pattern + exhaustive HTTP map typecheck | errors.ts, sync.errors.ts:12-135 | codes split under ENHANCE/DELETE |

### ENHANCE

| Part | Source | Enhancement |
| --- | --- | --- |
| Entity type | constants.ts:18-41 closed enum | canonical registry descriptor (SPEC 5.2): processingMode, readOnly, serverConcurrencyPolicy, clientReconciliationPolicy as separate fields, patchSchemaRef; same descriptor accepted unchanged by client and server; no entity names in package |
| Error taxonomy | errors.ts 30 codes | generic subset only; add SYNC_CAPTURE_EXPIRED (renamed), SYNC_STREAM_NOT_CONFIGURED (renamed), SYNC_RATE_LIMITED, SYNC_INTERNAL; each code gains message key + default retryability (SPEC 13) |
| Audit event names | constants.ts:151-169 tied to activity-log type | generic string union owned here; product maps to its log |
| Stream names | constants.ts:143-149 fixed list | `streams: string[]` from product config |
| Attachment allowed types | constants.ts:115-120 fixed list | allowlist type + product config; default stays jpeg/png/webp/pdf |
| Patch field | schemas.ts:53 record | keep opaque, add size limit + product patchSchema hook in registry type |
| Health/status | schemas.ts:283-293, 578-602 | add minSupportedSchemaVersion; counts keyed by registry entity |

### FIX (do not copy without the correction)

| Flaw | Evidence | Fix required by SPEC |
| --- | --- | --- |
| schemaVersion hard equality, flag-day upgrades | constants.ts:15, schemas.ts:627 literal, sync.rules.ts:32-35 | version window N/N-1 minimum, min-version declaration (SPEC 16.1, D3) |
| Failed results stored permanently; transient fault burns key | slice 02 idempotency section | `retryable` on every failure; transient never terminal (SPEC 8.4) |
| IN_FLIGHT can be terminal after crash | sync.service.ts:833-859 (server, but contract must forbid it) | lease + reclaim semantics in contract (SPEC 8.3); conformance test 7 |
| Checkpoint expiry signalling ambiguity (410 vs 200 body) | slice 01 R3, slice 02 pull | 410 whole-request only (SPEC 9.5) |
| Bootstrap is feed replay, not snapshot | sync.service.ts:1037-1087 | snapshot semantics + consistency checkpoint (SPEC 9.4) |
| Feed contains sync-originated writes only | insertChange callers, slice 02 | contract requires all authoritative writes append (SPEC 9.1); server package owns enforcement |
| Unknown entity silently skipped, checkpoint advances | slice 01 R6 | dead-letter/metric rule (SPEC 16.3) |
| Attachment signature does not bind size/type | sync.attachments.ts, slice 02 | requiredHeaders + binding requirement (SPEC 11.1) |
| Confirm does not check parent existence/permission | slice 02 attachments | required in SPEC 11.2 |
| No patch/batch size limits | schemas.ts envelope | SPEC 14 limits + error shapes |
| reasonCode free string, reason localised in contract | schemas.ts:77-95 | code from taxonomy or product namespace; message keys only, no catalogues (SPEC 13.1) |
| clientTimestamp could drive expiry | constants.ts:79 72h rule | server-time-only rule (SPEC 8.5) |
| No declared batch dependencies; dependents could apply after prerequisite failure | schemas.ts:48-64 (no dependency field) | `dependsOn` + server enforcement + `blocked` result, key never burned (SPEC 6.5, 7.5) |
| Scope/tenancy implicit; orgId echoed in DTOs, user/device optionality undefined | schemas.ts:299, 509, 567 | canonical scope model: tenant always (synthetic single-user), user/device optional with representations + switching rules (SPEC 3.1) |
| Replay after retention could re-apply; no stale-client fencing | constants.ts:75 retention only | fencing refusal + pending-mutation fates, never auto-rekey/drop (SPEC 8.7) |
| Lifecycle vocabularies drift (voided/rejected, missing uploaded/superseded) | constants.ts:63-72, 130-136 | one wire vocabulary + transition tables (SPEC 10.1, 11.3, 12.1); VOIDED only, UPLOADED and superseded defined |
| Error retryability implied per side; no transmitted classification | errors.ts, sync.errors.ts | classification transmitted + derivation rules; auth whole-request, conflict own status (SPEC 13.5) |
| Delete-absent semantics unspecified beyond applied | slice 02 pull/bootstrap | version/feed/tombstone/replay semantics (SPEC 9.7) |
| Id formats loose UUID | schemas.ts:48-59 | UUIDv7 standardised for mutation/entity/dependency/resolution ids, permitted formats explicit (SPEC 6.6) |

### DELETE (do not migrate)

| Part | Source | Why |
| --- | --- | --- |
| Entity enum + writable list | constants.ts:18-41 | product registry replaces it |
| Capture patch schemas (4 domain patches + line schemas) | schemas.ts:110-243 | product contracts own patch shapes |
| Domain imports (3 contract modules) | schemas.ts:1-6 | dependency rule SPEC 4.1 |
| Domain error codes (payment expiry, period closed, price mismatch) | errors.ts | product error namespace |
| Locale catalogues en/ar | locales/ | codes + keys only; catalogues product-owned |
| Pending-payment expiry constant | constants.ts:79 | product policy, server-time rule stays |
| Reconciliation job key | constants.ts:140 | server package concern |
| Quantity/money/rate helper schemas | schemas.ts:24-33 | domain helpers, not wire contract |
| orgId fields in DTOs | schemas.ts:299, 509, 567 | tenancy shape SPEC D2; default is no tenant echo |

### ADD (no source equivalent)

- Canonical entity registry descriptor types + validation
  helper + shared registry example fixture (SPEC 5.2),
  consumed unchanged by client and server conformance.
- `dependsOn` declaration + `blocked` result +
  SYNC_DEPENDENCY_BLOCKED.
- Canonical scope types + identity-key helper (SPEC 3.1).
- Stale-client fencing error SYNC_STALE_CLIENT +
  recovery contract (SPEC 8.7).
- `classification` on every transmitted error +
  SYNC_DEVICE_REVOKED (SPEC 13.5, 17.4).
- `retryable` + `retryAfterMs` on results and errors.
- `minSupportedSchemaVersion` in status; version-window
  types and negotiation rules.
- Message-key map `sync:errors.<CODE>` per code.
- Whole-request error envelope schema (SPEC 13.3).
- Limits constants module mirroring SPEC 14, with
  tighten-only product override type.
- Conformance test suite skeleton (SPEC 15) as the
  package's own tests, including import-boundary and
  export-surface snapshot.
- Usage example in README: registry definition, parse at
  boundary, error handling by code. (Docs, not code,
  but gated with first code PR.)

## 2. Sequence and gates

Ordering only; coordinator sets dates against the live
board. Contracts scaffold by consumer need, with the
client package, after staging proof (D-0009 sequence).

- Phase 0 — Decisions: SPEC D1–D6 ruled or explicitly
  deferred with owner (Khaled + 013). Gate: no code PR
  opens while D1 (down-sync model) or D3 (version
  window) is unruled, because both change shapes.
- Phase 1 — Skeleton: manifest, build, export surface
  (empty + version constant), import-boundary test,
  export snapshot. Gate: CI green, boundary test fails
  on a planted forbidden import (prove the guard).
- Phase 2 — Core shapes: envelope (incl. dependsOn,
  UUIDv7), batch, results (incl. blocked +
  classification), canonical registry descriptor, scope
  types, limits, error taxonomy + keys. Characterisation
  tests ported from books contracts tests (25 cases)
  adapted to registry model.
  Gate: SPEC 15 tests 1–6, 15–21, 24–25 green.
- Phase 3 — Feed shapes: pull, bootstrap, conflict
  lifecycle, status, stale-client fencing shapes.
  Gate: tests 9–12, 22 (shape level; behaviour proven
  in server package).
- Phase 4 — Attachment + capture lifecycle, health +
  token shapes. Gate: tests 13–14, 23 shape level.
- Phase 5 — First consumer wiring: client package
  parses every response through these schemas; no
  hand-duplicated shapes remain in the consumer.
  Gate: consumer boundary test + on-device wiring proof
  owned by client plan.
- Phase 6 — Hardening: fuzz/property tests on envelope
  (unknown fields, oversize, malformed checkpoint),
  compatibility fixture corpus (previous-version
  payloads) checked in. Gate: fixture corpus passes
  against current schemas.

## 3. Risks

- Registry model under-specified → every product invents
  descriptor fields. Mitigation: Phase 2 reviews
  descriptor against two product sketches before code.
- Error taxonomy split wrong → product codes shadow
  generic ones. Mitigation: product codes must be
  namespaced and a test rejects collisions.
- Version window chosen too short → flag day returns.
  Mitigation: D3 ruled with slowest-client evidence.
- Capture-in-core (D5) bloats contract for non-capture
  consumers. Mitigation: decide before Phase 4; shapes
  are separable.
- Copying shapes without FIX items because they are
  server-side. Mitigation: conformance tests 7–11 are
  contract tests here, behaviour tests in server plan;
  both must exist.
- Dates collide with D-0009 queue; reviewer capacity.
  Mitigation: ordering only, coordinator commits.

## 4. Definition of done for this package

SPEC 15 tests green in CI; export snapshot reviewed;
README usage example compiles against the package;
first consumer parses through it with no duplicated
shapes; PROGRESS.md fully checked with evidence links.

## 5. Testing strategy — verify, do not assume

Testing is a deliverable of this package, not a
follow-up. No compatibility claim without evidence.

- Conformance suite: every SPEC section 15 case as an
  executable test shipped for consumers to run against
  their implementation.
- Golden wire fixtures: checked-in payloads per shape
  and per supported schemaVersion; round-trip parse ->
  serialise -> parse is identity on semantic fields.
- Unknown field/entity/enum behaviour pinned by tests
  exactly as SPEC 16.3 states.
- Version matrix: old client x new server and new
  client x old server fixtures for every version in the
  supported window; below-minimum fails without burning
  the idempotency key.
- Error-code completeness: compile-time exhaustive map
  code -> HTTP status -> retryability -> message key;
  a new code without all three fails CI.
- Property/fuzz parsing: generated malformed envelopes,
  oversize patches, malformed checkpoints; parser never
  throws untyped, never partially accepts.
- Compatibility gates in CI: export-surface snapshot,
  fixture corpus from previous version must still parse,
  breaking-change checklist enforced on schema diffs.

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

Cross-package conformance examples (authority proof):
the shared registry example, a dependent-batch example
(prerequisite fails -> blocked -> later drain applies
with same id), a scope-switch example, a stale-fencing
example, and lifecycle transition examples from SPEC
execute UNCHANGED against client and server harnesses
with identical outcomes (SPEC 15 test 26). Any outcome
divergence is a defect in the diverging package, never
a local reinterpretation.

Second-consumer genericity proof: a minimal reference
app with a deliberately different shape (single-user,
non-mobile, no capture/promotion, append-only plus one
mutable entity) consumes all three packages with zero
kernel changes. Any kernel change it needs is recorded
as a named divergence with owner and date before it
lands.
