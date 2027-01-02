# Auth characterisation suite (S0)

Plan: `docs/plans/auth-build-plan.md` section 7 (S0) and 8.1. Issue #9.
Fleet Sync: #6.

One suite, a driver per target. It pins books behaviour we keep, before any
`@avuny/auth` package code exists, and later asserts the same behaviour on
ERP. Deliberate differences get an ID in
`docs/decisions/auth-divergence-log.md`; the suite asserts old behaviour on
books and new behaviour on ERP, with no skipped tests once a target is
configured.

**S0 measured 2026-12-22: 28/28 catalogue cases pass against books on the
local rig below** (plus a catalogue-coverage guard). No case remains
unclassified; weak-password resolved as D-AUTH-05, with new fixes
D-AUTH-06..08 from the same measurement — all ruled by Khaled
2026-12-22: `WEAK_PASSWORD` 422 on sign-up/change/reset, validated
before any proof is consumed; infrastructure accepts
email/phone/username, UI email-only for now; OTP re-verify does not
re-issue a proof; suspension revokes sessions.

## Books OTP delivery (measured, S0 finding)

Books delivers OTPs through `getMessageSender()` in its messaging module:
email via Resend, phone via WhatsApp. A test capture sink already exists:
`MESSAGE_SENDER_MODE=capture` (refused in production) keeps messages in
memory, and `MESSAGE_OUTBOX_FILE` appends one JSON object per line for
out-of-process suites. Conclusion: no test-only sink needs adding to books,
so no "books untouched" exception or approval is needed. The harness reads
codes from the outbox file, never from the database.

## Local rig (reproduce exactly)

No Docker on this VM and books' DB client is Neon-HTTP-only, so the rig is
plain Postgres 16 + `rig/neon-shim.mjs` (a minimal Neon HTTP proxy speaking
to Postgres via the `postgres` package from the books checkout) + books'
own test-support tooling. No books code changes — env/config only.

One command (starts everything, resets the DB, runs unit + HTTP + report,
stops the rig; `KEEP_RIG=1` leaves it running):

```bash
tests/auth-characterisation/rig/run.sh
# overrides: BOOKS_DIR=~/workspace/books-test RIG_DIR=/tmp/auth-char-rig
#            PG_PORT=55432 SHIM_PORT=4444 BOOKS_PORT=4100 FAILED_SEND_PORT=4101
```

What it does, step by step:

1. Postgres: `initdb` (as the `postgres` user; server refuses root) into
   `$RIG_DIR/pgdata`, trust auth, `127.0.0.1:55432`, database `avuny_test`.
2. Shim: `BOOKS_DIR=... PG_CONNECTION_STRING=postgres://postgres@127.0.0.1:55432/avuny_test NEON_SHIM_PORT=4444 node rig/neon-shim.mjs`.
   Books reaches it as host `db.localtest.me` (its local-proxy host);
   `rig/patch-dns.cjs` via `NODE_OPTIONS=--require ...` resolves that name
   to 127.0.0.1 without public DNS, and `db.localtest.me` is added to
   `NO_PROXY` so the egress proxy never sees it.
3. Fresh DB: in `books/apps/server`,
   `TEST_DATABASE_URL=postgres://postgres:postgres@db.localtest.me:55432/avuny_test ./node_modules/.bin/tsx src/api/test-support/cli.ts reset`
   (schema drop + all migrations + reference seed; test secrets come from
   the committed `.env.test.example` via `loadTestEnv`).
4. Two books servers via `src/api/test-support/e2e-server.ts` with
   `OTP_RESEND_COOLDOWN=60s` (production default; test-env default is 1s):
   - `:4100` normal, `MESSAGE_OUTBOX_FILE=$RIG_DIR/outbox.jsonl`
   - `:4101` failed-send, `MESSAGE_OUTBOX_FILE=$RIG_DIR/blocker/outbox.jsonl`

   Books reads `MESSAGE_OUTBOX_FILE` and nothing else; `MESSAGE_OUTBOX_OPT_IN`
   is a platform-only requirement and does not apply to these books commands.
     where `blocker` is a regular file, so the capture append fails fast.
     (Never an unwritable `/proc/...` path: Node mkdir-recursive hangs.)
   Health: `GET http://127.0.0.1:4100/api/health` → `{"status":"ok",...}`.
5. Suite:

```bash
cd tests/auth-characterisation
node --test unit.test.mjs
AUTH_CHAR_TARGET=books \
AUTH_CHAR_BASE_URL=http://127.0.0.1:4100/api \
AUTH_CHAR_OUTBOX_FILE=/tmp/auth-char-rig/outbox.jsonl \
AUTH_CHAR_DATABASE_URL=postgres://postgres@127.0.0.1:55432/avuny_test \
AUTH_CHAR_PSQL=/usr/lib/postgresql/16/bin/psql \
AUTH_CHAR_FAILED_SEND_BASE_URL=http://127.0.0.1:4101/api \
  node --test http.test.mjs
```

Notes for whoever reruns it:

- The driver resets only the auth tables of a test-named database at suite
  start (`driver.reset()`), so reruns against a live rig are clean; the
  full schema reset is step 3.
- Time-dependent cases shift DB timestamps (`driver.shiftTime`), audit
  reads and state seeding (suspension, duplicate identifier) go through
  `psql` against `AUTH_CHAR_DATABASE_URL`. Codes always come from the
  outbox. Each case uses its own identifier and client IP
  (`x-forwarded-for`, read by books outside production), and
  `x-client-platform: mobile` so refresh tokens travel in the body.
- Shim fidelity: params cross as raw text like the real Neon proxy. The
  shim overrides postgres.js's json serializer, which would otherwise
  double-encode jsonb params (audit metadata stored as a JSON string) —
  a rig artifact found and fixed during S0, not books behaviour.
- Check for concurrent sessions on the test DB before resetting
  (`ps aux | grep -E 'vitest|e2e-server'`); the reset drops the schema.

## Targets

| Env | Meaning |
| --- | --- |
| `AUTH_CHAR_TARGET` | `books` or `erp` |
| `AUTH_CHAR_BASE_URL` | API base URL incl. `/api` (books rig: `http://127.0.0.1:4100/api`) |
| `AUTH_CHAR_OUTBOX_FILE` | Capture outbox JSONL path (books: `MESSAGE_OUTBOX_FILE`) |
| `AUTH_CHAR_DATABASE_URL` | Direct Postgres URL of the test DB (time-shift, audit, seeding) |
| `AUTH_CHAR_PSQL` | psql binary (default `psql` on PATH) |
| `AUTH_CHAR_FAILED_SEND_BASE_URL` | Second instance with unwritable outbox (otp-failed-send) |

Without a target, `npm test` runs the harness unit tests and snapshot
checks only, and the HTTP file registers an explicit not-run failure.
That is an honest skeleton state, not a green characterisation run.

## Layout

- `harness/driver.mjs` — target driver interface + books/erp drivers
- `harness/cases.mjs` — case catalogue (id, slice, classification)
- `snapshots/books-auth-surface.json` — error codes/statuses, audit keys,
  OTP purposes, measured parameters, routes, OTP delivery finding,
  measured S0 findings
- `unit.test.mjs` — harness + snapshot unit tests (no target needed)
- `http.test.mjs` — the 28 HTTP cases, run only with a configured target
- `report.mjs` — catalogue counts by classification
- `rig/run.sh`, `rig/neon-shim.mjs`, `rig/patch-dns.cjs` — local rig
