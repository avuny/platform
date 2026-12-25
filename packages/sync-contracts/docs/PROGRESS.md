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
- [ ] SPEC reviewed and accepted by owner + coordinator

## Phase 1 — Skeleton

- [ ] Package manifest, build, dist exports
- [ ] Import-boundary test (schema library only)
- [ ] Boundary guard proven by planted forbidden import
- [ ] Export-surface snapshot test
- [ ] CI green on skeleton

## Phase 2 — Core shapes

- [ ] Entity registry descriptor types + validation helper
- [ ] Mutation envelope schema + field constraints
- [ ] Batch request/response + per-entry results with retryable
- [ ] Error taxonomy: codes, HTTP map, message keys, retryability
- [ ] Whole-request error envelope schema
- [ ] Limits constants (tighten-only override type)
- [ ] Characterisation tests ported and adapted
- [ ] SPEC conformance tests 1–6, 15–18 green

## Phase 3 — Feed shapes

- [ ] Pull query/response + change schema
- [ ] Bootstrap query/response (snapshot semantics)
- [ ] Conflict DTO + resolve request/response
- [ ] Status response with minSupportedSchemaVersion
- [ ] SPEC conformance tests 9–12 green (shape level)

## Phase 4 — Attachment, capture, health, token shapes

- [ ] Presign/confirm/attachment DTO schemas
- [ ] Capture DTO + promote/recover response schemas
- [ ] Health response schema
- [ ] Stream token response schema
- [ ] SPEC conformance tests 13–14 green (shape level)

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
- [ ] Second-consumer genericity proof: different-shape
  reference app, zero kernel changes or named divergences
