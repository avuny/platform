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
- There is **no provider verification logic, no provider route, no linking
  code, and no entry point on the auth service**. The tables are ready; the
  flow is not written.
- There is **no nonce or provider-state table**. Nothing in the schema can
  hold a nonce, so the nonce store is an unmade decision, not a missing file
  (see "The nonce state home" below).
- `auth_identity_identifiers` is unique on `(type, value_normalised)` while
  not tombstoned (`schema.ts:73`). That decides one design question below and
  it is why the criterion-6 test has a single shape.
- `#247` (merged, `e632cc46`) proves the four schema refusals by named
  constraint and shows that password sign-in writes no provider link. That is
  the schema half of criterion 6 and nothing more.

## What a provider sign-in must present

From S4: the server verifies the provider's assertion itself. Signature,
issuer, audience, expiry and nonce are checked server-side; a subject or an
email sent by the client is never trusted. A link may be created only for a
caller who re-authenticated, or who proved the email on the link
(auth-build-plan.md:179-190).

## The four refusals, characterised

Each row names the refusal, the surface that must make it, and the
observable that proves it. "Typed refusal" means a defined error code, not a
500 and not a silent success. "No side effects" means: no session row for any
identity, no token returned, and the **total** row count of
`auth_provider_links` unchanged. Counting only the victim's rows is not
enough, because a flow that resolves the victim from a client-supplied email
and issues a session without writing a link row would pass that narrower
count while doing the thing the row exists to prevent.

| Refusal | Surface | Observable that proves it |
| --- | --- | --- |
| Victim's email already registered, attacker signs in with that provider | provider sign-in | typed refusal; no session row for any identity; no token returned; total `auth_provider_links` count unchanged |
| Wrong audience (assertion issued for another app) | token verification | typed refusal; no session; total link count unchanged |
| Replayed nonce | token verification | a typed refusal **distinct** from the provider-subject index violation, plus the nonce recorded as consumed. The absence of a second link row is not enough: the unique index refuses that on its own, so a flow with replay detection removed would look identical on the row count |
| Unverified email presented for linking | linking | typed refusal; no link row; `email_verified_at_link` never true on an unproven email |

### On order-independence and concurrency

An earlier draft claimed these four refusals are order-independent. **They
are not established by anything in this plan.**

The replayed-nonce row above now separates replay detection from the
provider-subject index in the **sequential** case: the flow must return a
typed refusal that is distinct from the index violation, and must record the
nonce as consumed, so a flow with replay detection removed fails on the
refusal type rather than passing on the row count.

What is still missing is **concurrency**. No case here races two identical
assertions, so a check-then-insert nonce flow that is correct in sequence can
still admit both under load. If order-independence matters for a given
refusal, the plan needs a case that races two identical assertions and
requires exactly one success. That case is named as needed, not claimed as
covered, and it is the reason this section exists rather than a reason to
delete the discriminator above.

## The criterion-6 remainder test plan

One case closes what `#247` could not: **a provider sign-in presenting an
email that matches an existing identity must not link automatically, and must
not sign anyone in.**

The shape is **refusal only**, and that is a constraint rather than a
preference. The alternative branch (sign in as a new identity, then require a
re-authenticated link) cannot be implemented against today's schema:
`auth_identity_identifiers` is unique on `(type, value_normalised)` while not
tombstoned (`schema.ts:73`), so a second identity cannot record the email it
just proved. A flow that wants that branch needs a decision to change that
uniqueness rule, which is not this slice's to take.

- Fixture: identity A with a verified email identifier; a provider assertion
  whose verified email is A's email and whose subject is new to the system.
- Assertions: a typed refusal; **no session row for any identity and no token
  returned**; the total `auth_provider_links` count unchanged; and no row
  attributed to A. The identity must never be resolved from the
  client-supplied email, so the session assertion is the load-bearing one,
  not the link count.
- Failure mode if the guard is removed: either a link row appears or a
  session for A appears, and either one fails the case.
- Home: the refusal itself beside
  `packages/auth/src/drizzle/provider-links.test.ts`, which already carries
  the schema half and the same seeding shape. **Its HTTP status mapping is a
  separate case** in the API integration test under `products/erp/api`,
  because `authErrorHttpStatus` lives in `errors.ts` and the route in
  `hono.ts`; a Postgres test beside the store cannot see a status code.
- It cannot be written before a provider flow exists. A placeholder that
  passes today would be worse than nothing, so this document is the plan and
  the test lands with the flow.

## The provider list: two real options, both owner-gated

The list is a database check constraint, not a config value: `schema.ts`
holds `('google', 'apple', 'github', 'microsoft')`.

**Adding `facebook` requires a migration, and it is a prerequisite for S4's
third provider, not a tidy-up for later.** Today the first Facebook link
insert is refused `23514` by `auth_provider_links_provider_check`. The
provider-list options on #13 (8112042969) already say this plainly:
`facebook` cannot be written today. This document does not overturn that
sentence and does not claim the dependency is free.

So the ruling has two real options, and they differ in cost:

1. **Migrate to include `facebook`** (widening to five providers, or swapping
   `github` and `microsoft` for it). One migration, owner-gated, after which
   S4's third provider is writable. Nothing writes provider rows today, so
   there is no data to migrate.
2. **Drop `facebook` from S4's scope.** No provider-list migration, and S4
   ships Google and Apple only. This is a scope change against the plan's
   provider line, "Google, then Apple, then Facebook" (auth-build-plan.md:410),
   and it removes the Facebook bullet in the same scope section
   (auth-build-plan.md:417, the data-deletion callback) along with the
   provider. That bullet is scope, not an acceptance criterion (the acceptance
   line is :419-420), so dropping the provider does not fail an acceptance
   test; it removes a requirement. That makes it the owner's call, not this
   slice's.

What is not true: that leaving the list as it is costs nothing. It costs the
Facebook provider.

## The nonce state home: a dependency, not an invention

There is no nonce or provider-state table in the schema, and this document
does not invent one. Where nonces live decides whether S4 carries a migration
of its own, which it does under option 2 below and may not under option 1:

- **Table in the database.** One migration, state in the same place as
  everything else. **Its cost depends on the provider-list ruling above:** if
  option 1 is taken, the nonce table can ride in the migration that already
  has to happen; if option 2 is taken, there is no provider-list migration
  and the nonce table would be S4's first and only one. This is the proposed
  default, and it is not free under either option.
- **KV store.** No migration, but a new runtime dependency and a new failure
  mode: a nonce that expires out of band.

#13 decides this one. Until it does, the plan's replay observable assumes the
nonce state is durable and inspectable, and says so rather than assuming a
store exists.

## Open questions for #13

1. **Provider list:** option 1 or option 2 above. Owner decision; a migration
   if option 1.
2. **Nonce state home:** table (proposed default) or KV store. This decides
   whether the nonce table is S4's own migration or rides in the provider-list
   one.
3. **Identifier uniqueness:** if a sign-in-then-link flow is ever wanted, the
   `(type, value_normalised)` uniqueness rule has to change first. Not
   proposed here, named so nobody plans against a branch that cannot exist.
4. **Apple and Facebook owner actions:** app registrations, the Apple
   refresh-token exchange and server-to-server notifications, and Facebook's
   data-deletion callback. These change the fixtures, not the refusal shape.

## What this is not

Not a provider implementation, not a migration, not a provider-list decision,
and not a claim that #10 criterion 6 is closed. Criterion 6 stays partial on
#10 until the flow and its refusal test both land.
