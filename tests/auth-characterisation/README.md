# Auth characterisation suite (S0)

Plan: `docs/plans/auth-build-plan.md` section 7 (S0) and 8.1. Issue #9.
Fleet Sync: #6.

One suite, a driver per target. It pins books behaviour we keep, before any
`@avuny/auth` package code exists, and later asserts the same behaviour on
ERP. Deliberate differences get an ID in
`docs/decisions/auth-divergence-log.md`; the suite asserts old behaviour on
books and new behaviour on ERP, with no skipped tests once a target is
configured.

## Books OTP delivery (measured, S0 finding)

Books delivers OTPs through `getMessageSender()` in its messaging module:
email via Resend, phone via WhatsApp. A test capture sink already exists:
`MESSAGE_SENDER_MODE=capture` (refused in production) keeps messages in
memory, and `MESSAGE_OUTBOX_FILE` appends one JSON object per line for
out-of-process suites. Conclusion: no test-only sink needs adding to books,
so no "books untouched" exception or approval is needed. The harness reads
codes from the outbox file, never from the database.

## Targets

| Env | Meaning |
| --- | --- |
| `AUTH_CHAR_TARGET` | `books` or `erp` |
| `AUTH_CHAR_BASE_URL` | API base URL of the running target instance |
| `AUTH_CHAR_OUTBOX_FILE` | Capture outbox JSONL path (books: `MESSAGE_OUTBOX_FILE`) |
| `AUTH_CHAR_DATABASE_URL` | Test database, for time-shifting and audit reads |

Without a target, `npm test` runs the harness unit tests and snapshot
checks only, and the HTTP cases report as not run (see `report.mjs`). That
is an honest skeleton state, not a green characterisation run: S0 is done
only when the suite is green against a named books instance, or every red
case is classified keep/fix in the divergence log.

## Layout

- `harness/driver.mjs` — target driver interface + books/erp drivers
- `harness/cases.mjs` — case catalogue (id, slice, classification)
- `snapshots/books-auth-surface.json` — error codes/statuses, audit keys,
  OTP purposes, measured parameters, routes, OTP delivery finding
- `unit.test.mjs` — harness + snapshot unit tests (no target needed)
- `http.test.mjs` — HTTP cases, run only with a configured target
- `report.mjs` — pass/fail/not-run counts
