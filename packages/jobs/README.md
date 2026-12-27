# @avuny/jobs

Postgres job queue core (#140 slice 1): idempotent enqueue, claim with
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

Schema: `jobs_jobs` in `@avuny/jobs/drizzle`, re-exported by each
product db package, which generates its own migrations. Slice 1 ships
the schema and queue core only: attempts history, transactional
outbox, typed handler registry, cron dispatcher and operator surface
are later #140 slices. No OTP codes or secrets in job payloads.

Who may import: any product surface or universal package. This
package imports only `drizzle-orm` (schema subpath).
