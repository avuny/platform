# @avuny/auth build plan (ERP first)

Rev 3 · 22 December 2026 · Approved by Khaled 22 December 2026: add to repo,
create slice issues, start implementing (S0 first). Unit tests in auth and
unit + integration tests in erp/api are critical for proof.

## 1. Goal and scope

Turn the auth logic that already works in books into one package,
`@avuny/auth`, prove it in ERP, then reuse it in Workout. Books is not
modified; it converges later.

In scope: identity, identifiers, passwords, OTP, sessions, social sign-in,
account deletion, identity audit.

Out of scope: permission engine, membership and profiles (product code), org
activity log, server-side guests, POS PIN, entitlements and quotas, admin
console UI, sync, MFA and passkeys, email/SMS provider choice, publishing
machinery, books code changes.

Sources: AUTH-PACKAGE-ANALYSIS.md (books read at `origin/dev@a0685d71`, not
verified against main) and two reviews. Where this plan contradicts the
analysis, the plan wins.

## 2. What changed since rev 2

From the latest review:

| Problem | Fix |
| --- | --- |
| scrypt N=2^17 takes 128 MiB; a Worker isolate has 128 MB in total | Superseded 2026-12-22 (D-0005): books PBKDF2, see Q1 |
| The HTTP suite could not read OTPs or move time on books | A harness per target (8.1) |
| Refresh grace could hide a stolen token | One row per refresh token (4.3) |
| Good sign-ins counted against the IP; a count(*) guard is not atomic | Counter table with reservations (4.2) |
| The auth schema had two homes | Only `@avuny/auth/drizzle` (section 6) |
| A reset could commit while old sessions survived | Revocation joins the transaction (4.1) |
| Social login had no slice; deletion waited on ERP work | New S4; deletion split into S5 and S7 |
| Slice 1 was too big | Split into S1 and S2 |
| Seven public ports for one adapter | Ports are internal (changes a rev 2 decision) |
| No tombstone column, re-auth purpose, revoke retry, CSRF rules or key versions | Added (4.4, 4.6, section 6) |
| Only agents reviewed the code | Human security review before production |

Also found in this rewrite:

| Gap | Fix |
| --- | --- |
| A stolen session could add an email, then reset the password | Re-authentication for sensitive actions (4.5) |
| A sign-in started before a reset or deletion could still create a session | security_version checked under a lock (4.3) |
| An org admin could reset an account also used personally | Admin reset for managed accounts only (4.5) |
| The last sign-in method could be removed | Refused (4.5) |
| neon-http has no interactive transactions; Hyperdrive caches reads by default | Runtime rules (5.4) |
| A script could get a refresh token in a response body by claiming to be mobile | Cookie in, cookie out (4.6) |
| The lint rule named a service/ folder that does not exist | Real paths (5.3) |

## 3. Fixed decisions (do not reopen)

Product and order:

- ERP is the first consumer, because the logic already exists in books.
- Workout adopts as soon as social sign-in and core deletion are proven in
  ERP. It does not wait for ERP members or admin.
- Books is untouched: port, don't share. Every auth, audit or OTP fix on
  either side goes in the divergence log and gets ported.
- Characterisation tests come before package code.
- Work ships in vertical slices, with proof before a dependent slice starts.
- No server-side guests in v1; Workout's free tier stays on the device. The
  schema must not block guests later.

Architecture:

- One package, `@avuny/auth`, with a `./audit` subpath. OTP lives inside it.
  No `@avuny/users` package: identity belongs to auth, membership to ERP,
  profile to each product.
- Factories with a deps object (`createAuthService(deps)`). No classes, DI
  container, lazy singletons or import-time singletons. One composition root
  per product API.
- Core never imports Drizzle, Neon or Hono. The package holds no secret and
  no default secret.
- The permission engine stays ERP code until a second product needs it.
- Error codes, audit event keys and OTP purposes are immutable once shipped,
  and adopted from books verbatim (including FORGET_PASSWORD). A changed
  meaning gets a new code.
- No OTP outbox: it would store plaintext codes. One exception is approved and
  constrained: the Node E2E capture adapter may append messages, OTP included,
  to the one fixed gitignored `products/erp/web/.e2e/outbox.jsonl` (an inherited
  `MESSAGE_OUTBOX_FILE` is ignored), only with an explicit
  `MESSAGE_OUTBOX_OPT_IN=true`, never by default and never in production
  ([`khni`, 2 January 2027](https://github.com/avuny/platform/issues/420#issuecomment-8309182237)).
- Repo content is English.
- Inheritance: erp db package inherits books `packages/db` structure,
  AGENTS.md and conventions; erp/api inherits books `apps/server` structure
  and module layout, cleaned of redundancy. Deviations are named and
  approved. Agent-037 reviews both against the books originals.

## 4. Security rules

Every slice must meet these. Each is stated once, here.

### 4.1 Transactions

Commit on its own when a rollback would help an attacker. Join the caller's
transaction when a partial commit would.

| Write | Mode |
| --- | --- |
| Throttle counters, OTP attempts, challenge void, refresh-reuse revocation, sign-out, failure audit | Own commit |
| Identity, identifier, credential and provider-link writes; proof consume; success audit | Caller's transaction |
| Session revocation caused by password reset or change, suspension or deletion | Same transaction as that change |

- Own-commit writes run before the caller opens a transaction, never nested
  inside one.
- Email, SMS and provider calls never run inside a transaction.
- "Atomic" means a conditional statement, a unique constraint, or a short
  transaction holding a row lock. An unlocked read-then-write fails review.
- Sign-in reads may retry once on a connection failure. Writes never
  auto-retry.

### 4.2 Throttling

- Reserve an attempt before checking the password: an atomic upsert on one
  counter row for the identifier HMAC and one for the IP. At the cap, reject
  without hashing.
- On success, release that reservation from both counters, then clear the
  identifier counter. The IP counter is never cleared.
- On failure or crash, the reservation stays.
- OTP send limits use the same mechanism. Audit rows are never used for
  counting.
- Fixed windows allow up to twice the cap across a boundary. Accepted for v1.
- The IP comes only from the platform header (CF-Connecting-IP). Group IPv6
  by /64.
- An unknown identifier still runs a password verify against a dummy hash
  with current parameters.
- Put an edge rate limit in front of auth routes, because released successes
  do not cap hashing cost.

### 4.3 Sessions and refresh

- An access token lives 15 minutes, and the session row is checked on every
  request, so revocation is immediate.
- One row per refresh token, hashed. Rotation runs under a lock on the
  session row:

| Presented token | Result |
| --- | --- |
| Current: unused and not retired | Rotate |
| Used, its replacement unused, inside the grace cap | Lost response: retire that replacement, issue another |
| Used, and its replacement was used or the cap passed | Reuse: revoke the session, audit |
| Retired | Reuse: revoke the session, audit |
| Unknown, or session revoked or expired | Reject |

The "Retired" row catches theft: if a thief replays R1 after you received
R2, your next use of R2 ends the session.

- The shared client runs one refresh at a time, across web tabs too.
  Otherwise a user can log themselves out.
- Creating a session locks the identity row and checks that status and
  security_version still match what was read before the password check.
  Password reset or change, suspension and deletion bump the version.
- Suspension revokes all sessions in the same transaction, and refresh
  refuses suspended identities (Khaled ruling D-AUTH-08, 2026-12-22;
  books measured not revoking).
- Updating last_sign_in_at is best-effort and never blocks sign-in.
  `last_sign_in_at` and `last_active_at` are distinct (khni N3C, #441):
  the former moves only on sign-in/session creation; the latter moves
  on sign-in/session creation and on refresh, and never on ordinary
  authenticated requests (no per-request database write).

### 4.4 OTP and proofs

- Purposes: SIGN_UP, ADD_IDENTIFIER, UPDATE_IDENTIFIER, FORGET_PASSWORD, plus
  the new REAUTHENTICATE.
- Store only HMACs of codes and destinations. Challenges are keyed by
  challengeId and identifier.
- One live challenge per identifier and purpose (unique index). Cooldown,
  send limits and attempt caps are atomic; an attempt is counted before the
  code is compared.
- Proofs are single-use, bound to purpose and identifier (plus identity and
  session for re-auth), and typed so a proof can never pass as an access
  token. A verified challenge cannot verify again and re-verification never
  re-issues a proof (Khaled ruling D-AUTH-07, 2026-12-22).
- Send after the response (waitUntil or a queue). A failed send voids the
  challenge.
- Unknown or undeliverable identifiers get the same response and a decoy
  challenge.

### 4.5 Accounts

- Re-authenticate (password, REAUTHENTICATE proof or fresh provider check)
  before changing identifiers or password, linking or unlinking a provider,
  or deleting the account.
- A REAUTHENTICATE code goes only to a contact already on the account.
  Notify existing contacts of the change.
- Keep one working sign-in method: a provider link, or a password plus an
  identifier. Removing the last one fails.
- No auto-linking on an email match. Linking needs a re-authenticated user
  or proof of that email.
- A provider email counts as verified only if the provider says so. Treat
  Facebook email as unverified.
- At most four identifiers and one primary.
- Identifier types never overlap: emails have a dot in the domain and org
  slugs have none, so name@orgslug is a managed username. Plain usernames
  have no @. Phones are E.164.
- Infrastructure accepts email, phone and username identifiers; the
  current UI accepts email only. Email-only is a UI restriction, never an
  infrastructure one (Khaled ruling D-AUTH-06, 2026-12-22).
- ERP admin create and reset apply only to accounts that org manages: no
  personal email, phone or provider link, and no other membership.
- A weak password is `WEAK_PASSWORD` 422 on every route that sets one
  (sign-up, change, reset), and the password is validated before any
  proof is consumed, so a rejected password never burns a proof (Khaled
  ruling D-AUTH-05, 2026-12-22; books measured sign-up answering 401
  `INVALID_CREDENTIALS` with the proof consumed first).

### 4.6 Web, keys and logs

- Serve web and API from the same site (custom domain; a pages.dev front end
  with a workers.dev API is cross-site).
- Cookies are HttpOnly, Secure and SameSite=Lax or stricter. Every write
  that reads or sets an auth cookie checks an allowed Origin and a JSON
  content type. Mobile uses bearer tokens.
- A refresh token that arrived as a cookie leaves only as a cookie, whatever
  the client says it is.
- HMAC, encryption and signing keys are versioned (kid for JWTs) so they can
  rotate.
- Never log or audit passwords, codes, tokens or raw unknown identifiers.

## 5. Package design

### 5.1 Exports

| Export | Contents | Used by |
| --- | --- | --- |
| `.` | Service factories, errors, rules, public types | Product API composition root |
| `./audit` | Record, query (behind a product permission check), event keys | Server modules |
| `./contracts` | Client-safe schemas, error codes, DTOs | Clients, product contracts |
| `./client` | Token storage, single-flight refresh | Web, mobile |
| `./hono` | Optional routes for standalone auth endpoints | Product API |
| `./drizzle` | Schema and createAuthStore(db) | Product db package, composition root |
| `./testing` | Fake clock, recording delivery sink | Tests only |

All other deep imports are lint-banned. A bundle test proves no server code
is reachable from `./client` or `./contracts`.

`./hono` handles parsing, transactions for standalone endpoints and
Result-to-HTTP mapping. Endpoints that combine auth with product writes
(invite accept, deletion guards) are hand-written product use cases.

### 5.2 What a product supplies

The store, keys and provider secrets, policy values, delivery.send and
schedule.afterResponse. Ports are internal types and `./drizzle` is their
only implementation. Writes that products compose (sign-up, invite accept,
deletion) take the caller's transaction. Expected failures return a typed
Result; a throw means infrastructure failure.

### 5.3 Layout and boundaries

```text
packages/auth/src/
  index.ts  deps.ts  ports.ts
  service.ts  rules.ts  errors.ts  types.ts
  session/  otp/  audit/
  providers/  Google, Apple, Facebook checks
  crypto/     hashing, HMAC, tokens
  drizzle/    schema, queries, row mapping
  hono.ts  client.ts  contracts.ts  testing.ts
```

Lint rules (guidance-check verifies the paths exist):

- `src/audit/**` never imports `src/service.ts`, `src/otp/**` or
  `src/session/**`.
- Core never imports `src/drizzle/**` or `src/hono.ts`.

### 5.4 Runtime rules

- Adapters need interactive transactions. Drizzle's neon-http driver refuses
  them, so use the Neon WebSocket pool or Hyperdrive, with connections
  created per request.
- With Hyperdrive, turn query caching off for auth. It is on by default and
  could keep accepting a revoked session for over a minute.
- Password hashing is books' WebCrypto PBKDF2 (D-0005): native
  deriveBits, not a JS CPU loop (books #1641).

## 6. Data model

One home: `@avuny/auth/drizzle`. Each product re-exports it from its db
package and generates its own migrations; no product redeclares an auth
table. Migration numbers are allocated at merge. ERP starts from an empty
database; no books data moves before S8.

| Table | Key columns | Notes |
| --- | --- | --- |
| identities | status, security_version, last_sign_in_at, deleted_at | active, suspended, deleted. No profile, org, role or password |
| identity_identifiers | identity_id, type, value_normalised, is_primary, verified_at, tombstoned_until | Unique (type, value_normalised); a tombstoned row stays reserved until purged |
| password_credentials | identity_id, hash, algorithm, params | pbkdf2-sha256, bcrypt-legacy (books formats). No row for social-only accounts |
| provider_links | identity_id, provider, subject, email_at_link, email_verified_at_link, token_encrypted, key_version | Unique (provider, subject) and (identity_id, provider). Tokens never logged or returned |
| sessions | identity_id, platform, idle_expires_at, absolute_expires_at, revoked_at, revoke_reason, ip, user_agent | One per sign-in |
| refresh_tokens | session_id, parent_id, token_hash, used_at, retired_at | Unique token_hash |
| otp_challenges | purpose, identifier_hmac, code_hmac, key_version, identity_id, session_id, attempts, max_attempts, expires_at, verified_at, consumed_at, voided_at | No plaintext |
| auth_throttle | scope, key_hmac, window_start, count | Unique (scope, key_hmac, window_start) |
| provider_revocations | provider, token_encrypted, key_version, attempts, next_attempt_at | Retry queue for deletion; row removed once revoked |
| audit_events | event_type, identity_id (no FK), identifier_hmac, key_version, ip, metadata, created_at | Books shape; metadata holds IDs and field names only |

Identifier and link changes lock the identity row, so the four-identifier
limit and the last-method rule hold under parallel requests.

Outside the auth schema, ERP only: profiles, memberships, invitations, POS
PIN. Workout uses the auth schema in its own database.

## 7. Delivery plan

Rules for every slice:

- One lane per agent, named on the board at claim time. Branch from dev, PR
  to dev.
- The author never merges. An independent review covers the exact head; a
  new head voids it.
- Evidence is a run or capture on that head, never a code read: CI with lint
  boundaries, typecheck, unit tests, Postgres adapter tests and the
  characterisation subset. The PR body answers each criterion. Unit tests in
  auth and unit + integration tests in erp/api are critical for proof.
- Order inside a slice: contracts, schema, adapters, service, routes, tests,
  proof.

| Slice | Delivers | Needs |
| --- | --- | --- |
| S0 | Characterisation suite | Nothing |
| S1 | Package, schema, sign-in, sessions | S0, Q1-Q4 |
| S2 | OTP and sign-up | S1, Q5 |
| S3 | Account management | S2 |
| S4 | Social sign-in | S3 |
| S5 | Account deletion (core) | S4 |
| S6 | Workout adoption | S5 |
| S7 | ERP members and admin | S3, Q7 |
| S8 | Books convergence | Later |

S6 and S7 can run in parallel. ERP must never have both memberships and
account deletion without the sole-owner guard.

### S0. Characterisation

Goal: pin the books behaviour we keep, before any package code.

Scope: `tests/auth-characterisation/`, a scope decision record, and the
divergence log at `docs/decisions/auth-divergence-log.md`.

Covers: sign-up, sign-in and duplicates; identifier classification; weak
password; throttle limits and windows; OTP issue, verify, cap, expiry,
cooldown, hourly limits and anti-enumeration; proof single use; refresh and
reuse; sign-out, sign-out-all, session list and revoke; password change and
reset; suspended accounts; every reachable error code and status; audit
keys and payloads.

Done when: green against books (instance named), or every red case is
classified keep or fix; snapshots of error codes, audit keys, OTP purposes
and measured parameters are committed; the report shows pass and fail
counts; no package code exists.

Khaled gate: any proposed behaviour change.

### S1. Package, schema, sign-in, sessions

Spike first: transactions on the chosen DB driver. Password hashing
needs no spike: books PBKDF2 is proven on Workers (#1641, D-0005).

Scope: package skeleton (fix the stub description "entitlements client"),
lint boundaries, AGENTS.md, `./drizzle` and crypto, ERP composition root,
`/auth/sign-in`, `/auth/refresh`, `/auth/sign-out`, requireAuth, cookie and
body tokens, contracts, error-to-HTTP map, en/ar keys. The harness seeds
test users.

Done when:

- The flows work end to end on ERP against real Postgres, and the migration
  applies to an empty database in CI.
- The sign-in, refresh and throttle races in 8.2 pass.
- The dummy-hash verify is tested at service level.
- auth.sign_in, auth.sign_out and auth.refresh_reuse_detected rows match the
  books shape.
- The schema is social-ready and the no-auto-linking rule is tested.
- Sign-in classification accepts email, phone and username at the
  infrastructure level (D-AUTH-06); suspension revokes sessions and
  refresh refuses suspended identities (D-AUTH-08).
- The S1 subset is green on ERP and the full suite is still green on books.

Khaled gate: approve the schema before the migration is written.

### S2. OTP and sign-up

Scope: otp/, delivery and after-response scheduling, `/auth/sign-up`,
`/auth/send-otp`, `/otp/verify`. Tests read codes from the delivery sink,
never the database; production code has no test backdoor.

Done when: sign-up redeems a proof end to end and writes auth.sign_up; the
OTP, proof and duplicate sign-up races pass; a verified challenge cannot
verify again or re-issue a proof (D-AUTH-07); a weak password on sign-up
is `WEAK_PASSWORD` 422 with the proof not consumed (D-AUTH-05); a failed
send voids the challenge; known and unknown identifiers answer
identically.

### S3. Account management

Scope: forgot and reset password, password change, identifier add, remove
and set primary, managed usernames, session list, revoke and sign-out-all,
suspension, re-authentication.

Done when: reset revokes all sessions and change revokes the others, in the
same transaction (forced-failure test); reset and change write their audit
keys; a weak password on change or reset is `WEAK_PASSWORD` 422 validated
before any proof is consumed (D-AUTH-05); sensitive actions are refused
without fresh re-authentication; the last sign-in method cannot be
removed, even by parallel requests.

### S4. Social sign-in

Scope: server-side provider checks (signature, issuer, audience, expiry,
nonce), linking, and ERP routes behind a config flag. Never trust a subject
or email sent by the client. Google, then Apple, then Facebook. Instagram is
excluded: personal accounts cannot sign in with it.

- Apple: exchange the authorization code at first sign-in and store the
  refresh token encrypted, or it cannot be revoked later. Handle Apple's
  server-to-server notifications. Register the sending domain for
  private-relay addresses.
- Facebook: set a data-deletion callback or instructions URL.

Done when: attack tests pass (victim email registered first, wrong audience,
replayed nonce, unverified-email link) and sandbox flows are captured.

External: provider app registrations and secrets are owner actions. Ask in
one line with a proposed default and carry on with other work.

### S5. Account deletion (core)

Scope: one transaction revokes sessions, removes the password and provider
links, tombstones identifiers for 30 days, marks the identity deleted,
queues Apple token revocation and writes auth.account_deleted (a new key).
A daily job purges expired tombstones and retries revocations. Add a web
deletion-request page for Google Play.

Done when: no credential of any kind can sign in afterwards; a repeated or
parallel request returns a typed result; a failed Apple revoke is retried;
a sign-in racing deletion leaves no session.

### S6. Workout adoption

Scope: own database with the same schema, composition root, routes including
provider callbacks, and mobile using only `./client` and `./contracts`.

- Google, Facebook and Sign in with Apple. Apple requires a
  privacy-preserving option beside third-party login, and Sign in with Apple
  meets it.
- Quotas and entitlements live in Workout code, not auth.
- Syncing local free-tier data after sign-up is a separate plan.

Done when: sandbox flows are captured; lost-response refresh is proven on a
device; deletion is reachable in the app; the identity subset of the suite
is green.

Khaled gate: before store submission.

### S7. ERP members and admin

Scope: profiles, memberships, invitations, managed and portal users,
`/users/me`, and admin routes behind ERP permission checks. These tables
reference identityId; auth knows none of them.

- A sole owner transfers ownership before deleting the account (lock the org
  row; check and delete in one transaction).
- Deletion removes personal data and anonymises financial and legal records.
- Admin reset follows 4.5 and is audited with the admin's ID.

Done when: permission and escalation tests pass; two owners leaving at once
cannot orphan an org; the users subset is green.

### S8. Convergence (later, Khaled decides)

Either books consumes the published package, or an ERP cutover retires the
books copy. The schema keeps identity IDs and hash algorithms so accounts
can be imported. Decision record after S3 at the earliest.

## 8. Testing

### 8.1 Characterisation harness

One suite, with a driver per target for:

- routes and payloads
- reading OTPs from a mail or SMS sink
- moving time by editing timestamps in the test database, with short token
  lifetimes set by config
- reading audit rows
- seeding and resetting

First find out how books delivers OTPs. If the endpoint is configurable,
point it at the sink. If not, a test-only sink in books is an exception to
"books untouched" and needs Khaled's approval.

Deliberate differences get an ID in the scope record, and the suite asserts
old behaviour on books and new behaviour on ERP, with no skipped tests.
Known so far:

- A failed send voids the challenge (books leaves it live, with an otp.sent
  row).
- Success audit commits with its change.
- The dead uppercase ORGANIZATION_* audit entries are not adopted.
- Refresh, throttle and re-auth rules, wherever books differs.
- Weak password: `WEAK_PASSWORD` 422 on sign-up, change and reset,
  validated before any proof is consumed (D-AUTH-05, ruled by Khaled
  2026-12-22 after S0 measured books answering sign-up 401 with the
  proof burnt).

### 8.2 Races (real Postgres, no mocks)

| Race | Must hold |
| --- | --- |
| 100 password guesses, cap 5 | At most 5 reach verify |
| 30 good sign-ins from one IP, one after another | None throttled |
| 20 OTP verifies, cap 5 | At most 5 are compared |
| 50 OTP sends | Limit holds; one live challenge |
| 10 redemptions of one proof | One winner |
| Two refreshes of one token | One live refresh token |
| Reuse detected while the caller rolls back | Session stays revoked |
| Revoke, then an immediate request (also on a deployed preview) | Rejected |
| Same email signing up, or same provider linking | One wins; typed conflict, no 500 |
| Sign-in against reset or deletion | No surviving session |
| Remove link and identifier together | One sign-in method remains |

## 9. Risks

| Risk | Mitigation |
| --- | --- |
| The analysis read origin/dev, not main | S0 measures the real target |
| Password hashing CPU on Workers | Books PBKDF2 100k native deriveBits (#1641); algorithm/params in stored format |
| Books and the package drift apart | Divergence log; port every fix |
| Agents reviewing agents miss a flaw | Human security review of auth before production |
| Provider and store rules change | Re-check when S4 and S6 start |
| The schema fits ERP but not Workout | Check Workout's needs before the first migration |
| S1 waits on agent-037 packages | Use plain Zod and Hono in S1; adopt later |

## 10. Decisions for Khaled

| # | Question | Proposed answer | Blocks |
| --- | --- | --- | --- |
| Q1 | Password hash | Books PBKDF2-HMAC-SHA256, 100,000 iterations (D-0005, supersedes scrypt) | S1 |
| Q2 | Session lifetimes | Access 15 min, idle 30 days, absolute 90 days | S1 |
| Q3 | Refresh grace | Until the replacement is used, capped at 24 h | S1 |
| Q4 | Throttle | 5 per 15 min per identifier, 20 per 15 min per IP; keep books values if stricter | S1 |
| Q5 | OTP channels | Email first; SMS port defined but off | S2 |
| Q7 | platform_role and admin directory | ERP owns both | S7 |
| Q8 | Deletion (answered) | Confirm the 30-day tombstone and re-auth methods | S5 |
| Q9 | Import books accounts | Decide at S8 | S8 |
| Q10 | Audit scope and retention | Identity events only, 13 months; decide IP retention too | Any purge job |
| Q11 | Human security reviewer | Khaled or someone outside | Production |

Notes:

- Q1 (amended 2026-12-22, Khaled books-first rule, D-0005): books
  already evolved hashing through #1641 — bcryptjs blew the Workers
  CPU budget (sign-in 503/1102), so books uses WebCrypto
  PBKDF2-HMAC-SHA256 at 100,000 iterations, the Workers cap, stored
  format `pbkdf2-sha256$<iterations>$<salt>$<key>`, legacy bcrypt
  verify + best-effort rehash on sign-in, constant dummy hash.
  Platform reuses it verbatim; scrypt is dropped. Analyse books
  before inventing, always.
- Q2: ERP admin screens may shorten the idle time by config.
- Q4: a per-identifier cap lets anyone lock a known user out. Accept that
  for v1, or key the tight cap on identifier plus IP.
- Q5: SMS adds cost and pumping fraud. Sign-up and password reset both
  require an OTP proof.
- Q6 is answered: name@orgslug is a username identifier the package resolves
  at sign-in. Admin create and reset are ERP flows. Renaming a slug rewrites
  member identifiers in one transaction, audited.
- Q10: merging the org activity log into audit needs its own decision.

## 11. Parallel lane: foundation packages (agent-037)

Agent-013 builds auth and the Turbo pipeline; agent-037 migrates foundation
packages from books. Each reviews the other's PRs at the exact head, neither
approves their own, and Khaled merges.

Order:

1. `@avuny/zod`
2. `@avuny/utils`, split by purpose (date, string, result, pagination)
3. `@avuny/logger`, with no secrets or personal data in metadata
4. `@avuny/hono`
5. `@avuny/i18n` (en/ar, RTL)
6. `@avuny/web-ui` + `@avuny/mobile-ui` (renamed/split from the `@avuny/ui` stub, issue #35), last

Standard per package:

- Characterisation tests before cleanup; behaviour unchanged unless named in
  the PR and approved.
- Factories and pure functions; no classes or DI container.
- README, short AGENTS.md pointer, and a decision record for real choices.
- Consistent package.json: `@avuny/<name>`, same scripts and exports shape,
  `workspace:*`. Migration PRs are compared against the books original file
  by file — package.json, tsconfigs, exports, scripts, versions — not
  behaviour alone.
- Turbo tasks and caching proven in the PR (adapt books' turbo.json where it
  works).
- Universal packages never import from products; lint is never weakened to
  pass.
- One package per PR, labelled `agent:avuny-agent-037`, committed under its
  own bot identity.

First lane: `@avuny/zod` (inventory, characterise, migrate, prove), with the
plan posted on its issue before code.

## 12. Approval

Khaled approves:

1. The slice order, with S6 not waiting for S7.
2. Q1 to Q4.
3. Internal ports, which changes a rev 2 decision.
4. The schema in section 6, before the S1 migration.

Then S0 starts, and agent-037's zod lane can start in parallel.

Approved by Khaled 22 December 2026 with instruction to add this plan to the
repo, create slice issues and start implementing; unit tests in auth and
unit + integration tests in erp/api are critical for proof.

References: Cloudflare Workers limits; node:crypto on Workers; Hyperdrive
query caching; Neon transactions with Drizzle; OWASP Password Storage;
Apple account deletion; Meta data deletion callback.
