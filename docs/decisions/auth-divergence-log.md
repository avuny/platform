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
