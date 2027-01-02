# Auth divergence log

Scope decision record for S0 (plan `docs/plans/auth-build-plan.md` 8.1):
every deliberate difference between books behaviour and `@avuny/auth`/ERP
behaviour gets an ID here. The characterisation suite asserts old behaviour
on books and new behaviour on ERP, with no skipped tests once a target is
configured. Every auth, audit or OTP fix on either side is logged here and
ported. Khaled gate: any proposed behaviour change.

Measured live against books (local rig, suite README) 2026-12-22: 28/28
catalogue cases pass asserting books behaviour; no case remains
unclassified. D-AUTH-05..08 are fixes from that measurement — Khaled
gate applied before ERP asserts the new behaviour. Khaled ruled
D-AUTH-06/07/08 on 2026-12-22 02:30 EET and D-AUTH-05 on 2026-12-22
07:21 EET (below); none of D-AUTH-05..08 remains proposed.

| ID | Difference | Books (measured) | ERP / package | Class |
| --- | --- | --- | --- | --- |
| D-AUTH-01 | Failed OTP send | 500 `SERVER_ERROR` (not `OTP_DELIVERY_FAILED` 502); challenge stays live, `otp.sent` success row written before delivery | Failed send voids the challenge, typed delivery error | fix |
| D-AUTH-02 | Success audit | Mostly standalone awaited writes | Success audit commits with its change (same transaction) | fix |
| D-AUTH-03 | Dead audit keys | ORGANIZATION_CREATED/UPDATED/DELETED registered in contracts, but the DB `event_type` format check rejects writing them at all | Not adopted | fix |
| D-AUTH-04 | Refresh, throttle, re-auth rules | Books rules as measured in S0 snapshot (identifier 5 / IP 20 failures per 15m from audit rows; refresh reuse revokes session) | Plan section 4 rules (counter-table reservations, per-token refresh rows + grace, re-authentication) wherever books differs | fix |
| D-AUTH-05 | Weak password | <8 chars: 422 `VALIDATION_ERROR`, proof not consumed. >72 bytes: change/reset 422 `WEAK_PASSWORD` (reset proof kept), but sign-up 401 `INVALID_CREDENTIALS` with the proof consumed first | Ruled (Khaled, 2026-12-22): `WEAK_PASSWORD` 422 on every route (sign-up/change/reset), password validated before any proof is consumed | fix (ruled) |
| D-AUTH-06 | Identifier types over HTTP | HTTP identifier schema is email-only: phone/username get 422 `VALIDATION_ERROR` on sign-in/send-otp, although the internal classifier and DB support email/phone/username; uppercase email normalised | Ruled (Khaled, 2026-12-22): infrastructure keeps accepting email, phone and username identifiers; the current UI accepts email only. Package/API classification stays three-type; email-only is a UI restriction, not an infrastructure one | fix (ruled) |
| D-AUTH-07 | OTP re-verification | Same challenge + code verifies repeatedly and re-issues a proof until the proof is consumed or the challenge superseded | Ruled (Khaled, 2026-12-22): re-verify does not re-issue a proof — a verified challenge cannot verify again | fix (ruled) |
| D-AUTH-08 | Suspended account sessions | Suspension does not revoke sessions; refresh rotation does not check user status, so a suspended user's refresh token still rotates (new access token then rejected by auth middleware) | Ruled (Khaled, 2026-12-22): suspension revokes sessions; refresh refuses suspended users | fix (ruled) |
| D-AUTH-09 | Audit request-id source and validation | Books publishes the id with hono's `requestId()` middleware (`apps/platform-server/src/api/routes.ts:68`) and exposes it from the context (`packages/hono/src/utils/get-context.ts:25`, `c.get("requestId")`); the only raw `x-request-id` read in books is the middleware itself (`packages/hono/src/middlewares/request-logger.ts:9`), which honours any client value without format validation, and no books audit call site reads the raw header | ERP audit rows take `c.var.requestId`, published by `requestLogger` after validating `^[A-Za-z0-9._-]{1,64}$` (else a generated UUIDv7); a raw header read fails the source guard (`packages/auth/src/hono-routes/audit-request-id-guard.test.ts`) in every form the guard recognises - the literal, a constant or one-level imported constant, optional calls and optional-chaining receivers, bracket access, split-line accessors, and local aliases of `c.req` / `c.req.headers`; a header name computed by an expression is a named limit recorded in #322, and the AST pass in #323 is what would close it. Fixed in #304 / PR #309: ten call sites, not the five the issue listed | fix |

| D-AUTH-10 | Generic proof spend binding | Not measured for this operation; books behaviour is not asserted here | Ruled (khni, 2027-01-01, #420 comment `8281379250` N1): the generic `consumeProof` store operation requires identity binding enforced in the database statement, session binding is exact, purpose binding and single-use remain mandatory, and sign-up keeps its dedicated purpose-bound `redeemSignUp` flow with no generic null-identity exception (#412) | fix (ruled) |

D-AUTH-09 measured against books `a5915c8` (v0.11.0) on 2026-12-28 with `grep -rn 'x-request-id\|requestId'` over books' source: one raw-header read, in the middleware, and the context variable is the only path an audit writer can take. **Books port status: no books change is needed for the raw-header half** — books never read the header at an audit call site, so there is nothing to port back. The validation half is a books behaviour change (books accepts any client id) and books is untouched under the plan's "port, don't share" rule (`docs/plans/auth-build-plan.md` section 3), so it is not proposed here; if books is ever to reject malformed client ids, that is a separate books slice with the Khaled gate the log's scope decision requires.

| D-AUTH-11 | New audit key for identifier add | Books has no identifier-add route, so no key exists for it: `auth.identifier_added` appears nowhere in books at `a5915c8`, and the keys it does carry are the sign-in, identifier-removal and password ones | `auth.identifier_added` is written on a successful add, and the same key with outcome failure and metadata reason `duplicate_identifier` records a duplicate the caller is deliberately not told about (PR #403, head `6a3c62a9`) | new key - a divergence, not a carry-over |

D-AUTH-11 owner ruling: Khaled, in the owner decisions register, comment `8253385924` on #420 (https://github.com/avuny/platform/issues/420#issuecomment-8253385924), section 3D: "Record the `auth.identifier_added` event in the agreed audit contract", and section 3B, which requires the duplicate path to record the failed operation with reason `duplicate_identifier`. This row is the log's record of that new key, as it is the log's job to carry every deliberate difference in the auth audit surface.

Note on coverage: `auth.identifier_removed` exists as a key in `packages/auth/src/types.ts:101` and has no row in this log. The log's audit-key coverage was therefore already incomplete before this row, and this row does not repair that - it only records the key this slice adds.

| D-AUTH-10 | Sign-in through an identifier that was never verified | Books' sign-in path does not read verification state: `signIn` finds the identifier by normalised value, verifies the password and checks suspension without touching `verified_at` (`apps/server/src/api/modules/auth/shell/auth.service.ts` 224-266 at `a5915c8`), and its lookup does not filter verification state (`apps/server/src/api/modules/users/shell/users.repo.ts` 32-56). **The database closes the gap the service leaves open:** `user_identifiers_verified_chk` in `packages/db/src/schema/user/user-identifiers.ts` (at `a5915c8`) is `type = 'username' or verified_at is not null`, so an email or phone row cannot be stored unverified at all, and the only row that can carry a null timestamp is a username - which is exactly the row that should sign in. Books therefore relies on its schema rather than its service | ERP refuses at sign-in, after the password check and before the suspension reveal: the same `INVALID_CREDENTIALS` a wrong password gets, so it is neither an enumeration oracle nor a faster answer, with audit reason `unverified_identifier`. Usernames are exempt, matching the only null-timestamp row books permits. The ERP check also holds for rows that predate a constraint or arrive by a path that bypasses it, which a database check alone cannot cover (PR #402; this row is re-read at every gate rather than pinned to the commit that wrote it, because a sha written by the commit it describes is stale the moment it lands) | fix - defence in depth, not a books defect |

D-AUTH-10 owner ruling: Khaled, in the owner decisions register, comment `8253385924` on #420 (https://github.com/avuny/platform/issues/420#issuecomment-8253385924), section 3A: "An email or phone identifier with `verified_at = null` must not be accepted as a sign-in method", the refusal must reuse `INVALID_CREDENTIALS`, the password check must stay ahead of the verification check, the audit record must carry the documented internal reason, a username with `verified_at = null` stays eligible, and the divergence from books is explicitly authorised with the instruction to update the decision record rather than leave it undocumented. That ruling is the gate this row needed; it is a ruling on the rule, not approval of any particular pull request at its head.

Why this divergence exists: the two products enforce the same rule in different places. Books makes an unverified email or phone unstorable, which is a strong guarantee for every write that goes through its schema. ERP additionally refuses such a row at sign-in, which covers rows written before the constraint existed and any path that does not go through it. The owner's ruling (above) requires the refusal at sign-in; it does not say books is broken, and this record does not claim a live books hole. Books is untouched here under the plan's port-don't-share rule (`docs/plans/auth-build-plan.md` section 3), and whether books should also refuse at sign-in is a books decision, not this one.


| D-AUTH-12 | Live-wire session/revoke/password contract schemas (#424) | Books shapes: `changePasswordRequestSchema` (strength minimum in the schema), `sessionItemSchema` session-list row, `sessionId` parameter shape | ERP keeps the shapes its live wire already returns, now named in contracts: `changePasswordBodySchema` (plain strings, so a short new password answers `WEAK_PASSWORD`, not the validation envelope - D-AUTH-05), `listSessionsResponseSchema`/`sessionSummarySchema` describing the row this API returns, and `revokeSessionRouteParamsSchema` with `sessionId` a plain string so a malformed id answers the same 401 as an unknown one, not a 422. Recorded as deliberate, not accidental: adopting the books shapes is a wire change needing its own ruling, and nobody "corrects" these silently | divergence - recorded, adoption not ruled |

| D-AUTH-13 | Middleware-before-validation refusal precedence (#424) | Not measured for this operation; books behaviour is not asserted here | Protected routes declare `[originGuard, requireAuth]`, so a foreign-Origin request answers 403 and an unauthenticated one 401 before request validation can answer 422; a request that is both unauthenticated and malformed therefore gets the auth refusal, not the validation envelope. Recorded here as the observable behaviour the #424 declaration produces; whether books matches is unmeasured, and changing the precedence is a behaviour change under this log's Khaled gate, not a silent correction | divergence - recorded, precedence change not ruled |

## Scope

In scope for characterisation: sign-up, sign-in, identifiers, password,
throttle, OTP, proofs, sessions/refresh, password change/reset, suspension,
error codes/statuses, audit keys/payloads.

Out of scope: permission engine, membership/profiles, org activity log,
POS PIN, entitlements/quotas, admin console UI, sync, MFA/passkeys,
provider choice, books code changes.

## Books OTP delivery finding

Books delivers via `getMessageSender()`: Resend (email), WhatsApp (phone).
Test capture already exists (`MESSAGE_SENDER_MODE=capture`,
`MESSAGE_OUTBOX_FILE` JSONL, refused in production), so the harness needs
no books change and no exception approval.
