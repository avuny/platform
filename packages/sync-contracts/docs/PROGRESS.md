# @avuny/sync-contracts — Progress

Checkbox list mirroring IMPLEMENTATION-PLAN.md phases.

Status legend:

- `[ ]` not started
- `[~]` in progress (note owner + PR link beside it)
- `[x]` done — flips ONLY with a merged PR and an
  evidence link (PR, CI run, or test output) appended
  on the same line. No evidence, no check.
- `[!]` blocked — name the blocker and its owner.

Update rule: whoever merges the PR that completes an
item flips its checkbox in that same PR. This file is
never updated from board prose alone.

## Phase 0 — Decisions and docs

- [x] SPEC.md drafted (pure spec, no product knowledge)
- [x] IMPLEMENTATION-PLAN.md drafted (copy/enhance/fix/delete/add map)
- [x] PROGRESS.md drafted (this file)
- [ ] D1 down-sync primary model ruled
- [ ] D2 tenancy shape ruled
- [ ] D3 version window length ruled
- [ ] D4 deletion semantics ruled
- [ ] D5 capture in core vs extension ruled
- [ ] D6 device registration policy ruled (wire semantics fixed either way)
- [x] Codex review cure applied: contracts as canonical authority (one definition, one vocabulary, one conformance baseline)
- [ ] SPEC reviewed and accepted by owner + coordinator

## Phase 1 — Skeleton

- [ ] Package manifest, build, dist exports
- [ ] Import-boundary test (schema library only)
- [ ] Boundary guard proven by planted forbidden import
- [ ] Export-surface snapshot test
- [ ] CI green on skeleton

## Phase 2 — Core shapes

- [ ] Canonical entity registry descriptor types + validation helper + shared example fixture
- [ ] Mutation envelope schema + field constraints (UUIDv7, dependsOn)
- [ ] Batch request/response + per-entry results (blocked, classification, retryable)
- [ ] Canonical scope types + identity-key helper
- [ ] Error taxonomy: codes incl. SYNC_DEPENDENCY_BLOCKED / SYNC_DEVICE_REVOKED / SYNC_STALE_CLIENT, HTTP map, message keys, classification derivation
- [ ] Whole-request error envelope schema
- [ ] Limits constants (tighten-only override type)
- [ ] Characterisation tests ported and adapted (pinned source commit in plan)
- [ ] SPEC conformance tests 1–6, 15–21, 24–25 green

## Phase 3 — Feed shapes

- [ ] Pull query/response + change schema
- [ ] Bootstrap query/response (snapshot semantics)
- [ ] Conflict DTO lifecycle (open/resolved/superseded) + resolve request/response
- [ ] Status response with minSupportedSchemaVersion + offline-window/fencing discoverability
- [ ] Stale-client fencing shapes + pending-mutation fate contract
- [ ] Delete-absent semantics tests (version/feed/replay)
- [ ] SPEC conformance tests 9–12, 22 green (shape level)

## Phase 4 — Attachment, capture, health, token shapes

- [ ] Presign/confirm/attachment DTO schemas (PRESIGNED/UPLOADED/CONFIRMED/EXPIRED/FAILED transitions)
- [ ] Capture DTO lifecycle (VOIDED only discard state) + promote/recover response schemas
- [ ] Health response schema
- [ ] Stream token response schema
- [ ] SPEC conformance tests 13–14, 23 green (shape level)

## Phase 5 — First consumer wiring

- [ ] Client package parses all responses through these schemas
- [ ] No hand-duplicated wire shapes remain in consumer
- [ ] README usage example compiles against package

## Phase 6 — Hardening

- [ ] Fuzz/property tests: unknown fields, oversize, malformed checkpoint
- [ ] Previous-version payload fixture corpus checked in and passing
- [ ] Product error-code namespace collision test
- [ ] Definition of done met (plan section 4)

## Testing and genericity gates

- [ ] Conformance suite shipped and green in CI
- [ ] Golden wire fixtures + round-trip tests green
- [ ] Version matrix old/new both directions green
- [ ] Error-code completeness gate in CI
- [ ] Property/fuzz parsing suite green
- [ ] Compatibility gates (export snapshot, previous-
  version corpus) in CI
- [ ] Cross-package e2e verification phase green with
  fault injection and invariant assertions
- [ ] Cross-package conformance examples execute unchanged
  on client + server harnesses (registry, dependent batch,
  scope switch, stale fencing, lifecycle transitions)
- [ ] Dependency-blocked flow proven end to end (blocked ->
  prerequisite resolves -> same id applies, key never burned)
- [ ] Stale-client fencing proven end to end (refusal before
  apply, pending fates honoured, no double-apply)
- [ ] Second-consumer genericity proof: different-shape
  reference app, zero kernel changes or named divergences

Counts at last refresh: 55 checkboxes, 4 done, 51 open. Recount in any PR that adds or flips items.
