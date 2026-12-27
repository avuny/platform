# @avuny/jobs

Postgres job queue core + transactional outbox (#140 slices 1 + 11B): idempotent enqueue, claim with
`FOR UPDATE SKIP LOCKED` + lease + fencing token, complete / fail with
retry classes and dead-letter, heartbeat, expired-lease reclaim.
At-least-once: every enqueue carries an idempotency key derived from
the business fact, and every handler must be safe to run twice.
The retry class is mandatory at enqueue and fail (no default):
enqueue defaults `maxAttempts` to the class cap (5/8/5) and refuses
overrides above it. A job whose worker crashes on two consecutive
attempts dead-letters with reason `poison`.

The queue sits behind the `JobQueue` port. `createPostgresJobQueue`
takes a minimal SQL executor (`query(text, params)` — a `pg` Pool, a
pooled Client, or a transaction client, so enqueue can commit with
the business write). Core reads no env and holds no provider SDK; the
product composition root wires the executor.

Transactional outbox (slice 11B): business code calls
`insertOutbox(tx, event)` with the transaction client carrying its
own write, so the event commits or rolls back with the state change
— never publish-then-commit, never commit-then-publish. The relay
(`createPostgresOutboxRelay(executor, consumer).relayOnce()`) claims
due unpublished events oldest-first with `FOR UPDATE SKIP LOCKED`,
delivers at-least-once, and marks `published_at` only after the
consumer accepts; a crash between delivery and mark redelivers, so
consumers must deduplicate on `idempotencyKey` and be safe to run
twice. Consumer failure retries with internal-class job backoff;
after 8 attempts the event is `dead` — including a consumer that
crashes or hangs on every attempt, so no failure is ever recorded:
each relay first sweeps due `pending` rows already at 8 attempts
to `dead` (crash-exhaustion marker in `last_error`) instead of
invoking the consumer a ninth time. A slow-but-alive eighth
attempt still running past its lease is dead-lettered under it;
raise the lease for slow consumers. `otp` event types are refused
at insert and dead-lettered undelivered if a row bypasses the
helper: OTP codes never enter the outbox. This is the server
outbox; the client offline outbox in `packages/sync` is separate.

Schema: `jobs_jobs` + `jobs_outbox_events` in `@avuny/jobs/drizzle`,
re-exported by each product db package, which generates its own
migrations. Attempts history, typed handler registry, cron
dispatcher (which will schedule the relay every minute) and
operator surface are later #140 slices. No OTP codes or secrets in
job or outbox payloads.

Who may import: any product surface or universal package. This
package imports only `drizzle-orm` (schema subpath).
