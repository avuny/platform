# S4 provider flow: refusal characterisation and the criterion-6 remainder

Prep only. Routed by coordinator delta 8116691480 (27 Dec 2026) as the S4
slice on #13: characterise the provider flow's refusals and plan the test
that closes the last half of #10 criterion 6. This document builds nothing,
claims no provider support, and closes no criterion on its own.

Plan of record: [auth-build-plan.md](./auth-build-plan.md), S4 and S6.

## What exists today

Read at dev `e632cc46`, and proven in the Postgres job where a test covers it.

- `auth_provider_links` exists with unique `(provider, subject)`, unique
  `(identity_id, provider)`, a closed provider list
  (`google, apple, github, microsoft`), and a check that the encrypted token
  and its key version travel together (`packages/auth/src/drizzle/schema.ts`).
- `auth_provider_revocations` exists as a retry queue for deletion.
- There is no provider verification logic, no provider route, no linking
  code, and no entry point on the auth service. The tables are ready; the
  flow is not written.
- `#247` (merged, `e632cc46`) proves the four schema refusals by named
  constraint and shows that password sign-in writes no provider link. That
  is the schema half of criterion 6 and nothing more.

## What a provider sign-in must present

From S4: the server verifies the provider's assertion itself. Signature,
issuer, audience, expiry and nonce are checked server-side; a subject or an
email sent by the client is never trusted. A link may be created only for a
caller who re-authenticated, or who proved the email on the link
(auth-build-plan.md:179-190).

## The four refusals, characterised

Each row names the refusal, the surface that must make it, and the observable
that proves it. "Typed refusal" means a defined error code with its mapped
status, not a 500 and not a silent success.

| Refusal | Surface | Observable that proves it |
| --- | --- | --- |
| Victim's email already registered, attacker signs in with that provider | provider sign-in | typed refusal or a sign-in that creates **no** link row for the victim identity; zero new `auth_provider_links`; no session for the attacker |
| Wrong audience (assertion issued for another app) | token verification | typed refusal; no link row; no session |
| Replayed nonce | token verification | first use succeeds, replay refused; no second link row and no second session |
| Unverified email presented for linking | linking | typed refusal while `email_verified_at_link` would be false; no link row |

Two properties hold across all four: the refusal must not depend on the order
two requests arrive, and it must write no `auth_provider_links` row. The
second is what the criterion-6 remainder test asserts.

## The criterion-6 remainder test plan

One case closes what `#247` could not: **a provider sign-in presenting an
email that matches an existing identity does not link automatically.**

- Fixture: identity A with a verified email identifier; a provider assertion
  whose verified email is A's email and whose subject is new to the system.
- Assertion: the flow either refuses, or signs in without linking; in both
  cases `select count(*) from auth_provider_links where identity_id = A` is
  zero afterwards, and the refusal is typed.
- Failure mode if the guard is removed: an auto-link path inserts a row, so
  the count is no longer zero.
- Home: beside `packages/auth/src/drizzle/provider-links.test.ts`, which
  already carries the schema half and the same seeding shape.
- It cannot be written before a provider flow exists. A placeholder that
  passes today would be worse than nothing, so this document is the plan and
  the test lands with the flow.

## Where the provider-list ruling lands

The list is a database check constraint, not a config value. Narrowing it to
the three providers the plan names in S4 and S6 (`google, apple, facebook`)
is a **migration**, so it is a schema change with a review, not an edit.

Nothing is blocked by leaving the list wide: `github` and `microsoft` are
accepted by the schema and unreachable without code that offers them. The
recommendation on #13 (8112042969) is to narrow the check when the flow
lands, in the same migration that first needs the list to mean something.

## Open questions for #13

1. Does the flow refuse outright when a provider email matches an existing
   identity, or sign in and require a re-authenticated link afterwards? S4
   says linking needs re-authentication; it does not say which of the two the
   sign-in does. The refusal test above is written to accept either, and to
   require only that no link is created without proof.
2. Apple's refresh token and server-to-server notifications, and Facebook's
   data-deletion callback, are owner actions for app registration. They do
   not change the refusal shape, but they change the fixtures.

## What this is not

Not a provider implementation, not a migration, not a claim that #10
criterion 6 is closed, and not a decision on the provider list. Criterion 6
stays partial on #10 until the flow and its refusal test both land.
