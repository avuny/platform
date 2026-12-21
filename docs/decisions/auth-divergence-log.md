# Auth divergence log

Scope decision record for S0 (plan `docs/plans/auth-build-plan.md` 8.1):
every deliberate difference between books behaviour and `@avuny/auth`/ERP
behaviour gets an ID here. The characterisation suite asserts old behaviour
on books and new behaviour on ERP, with no skipped tests once a target is
configured. Every auth, audit or OTP fix on either side is logged here and
ported. Khaled gate: any proposed behaviour change.

| ID | Difference | Books | ERP / package | Class |
| --- | --- | --- | --- | --- |
| D-AUTH-01 | Failed OTP send | Challenge stays live, otp.sent row written | Failed send voids the challenge | fix |
| D-AUTH-02 | Success audit | Mostly standalone awaited writes | Success audit commits with its change (same transaction) | fix |
| D-AUTH-03 | Dead audit keys | ORGANIZATION_CREATED/UPDATED/DELETED registered, unused shape | Not adopted | fix |
| D-AUTH-04 | Refresh, throttle, re-auth rules | Books rules as measured in S0 snapshot | Plan section 4 rules (counter-table reservations, per-token refresh rows + grace, re-authentication) wherever books differs | fix |
| D-AUTH-05 | WEAK_PASSWORD status | 422 measured in snapshot | Decide after S0 measurement | unclassified |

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
