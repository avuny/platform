import { sql } from "drizzle-orm"
import {
  check, index, integer, jsonb, pgEnum, pgTable, text, timestamp,
  uniqueIndex, uuid,
} from "drizzle-orm/pg-core"

/**
 * Jobs schema (#140 decision 2, final names). Owned by
 * `@avuny/jobs` `./drizzle`, re-exported by each product db package,
 * which generates its own migrations; no product redeclares a jobs
 * table. Library and schema are both universal; the product owns
 * only its database.
 *
 * Slice 1 ships `jobs_jobs` only. `jobs_attempts` (attempt history)
 * and `jobs_outbox_events` (transactional outbox) land with their
 * own slices; nothing here pre-declares them.
 *
 * Conventions match @avuny/auth/drizzle: `jobs_` table/enum prefix,
 * app-generated UUIDv7 primary keys (deliberately no
 * `defaultRandom()`), timestamptz everywhere.
 */

const timestamptz = (name: string) => timestamp(name, { withTimezone: true })

export const jobStatusEnum = pgEnum("jobs_job_status", [
  "pending", "running", "succeeded", "dead",
])

export const jobs = pgTable(
  "jobs_jobs",
  {
    id: uuid("id").primaryKey(),
    type: text("type").notNull(),
    payload: jsonb("payload").notNull(),
    payloadVersion: integer("payload_version").notNull().default(1),
    status: jobStatusEnum("status").notNull().default("pending"),
    runAt: timestamptz("run_at").notNull().defaultNow(),
    attempts: integer("attempts").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(5),
    // Unique nullable: the enqueue idempotency guard. The port
    // requires a key on every enqueue; the column stays nullable so
    // operator-inserted rows are not forced to invent one.
    idempotencyKey: text("idempotency_key"),
    leaseOwner: text("lease_owner"),
    leaseExpiresAt: timestamptz("lease_expires_at"),
    // Incremented on every claim; completion/failure must match it,
    // so a zombie worker cannot overwrite a reclaimed job's result.
    fencingToken: integer("fencing_token").notNull().default(0),
    lastError: text("last_error"),
    createdAt: timestamptz("created_at").notNull().defaultNow(),
    updatedAt: timestamptz("updated_at").notNull().defaultNow(),
    completedAt: timestamptz("completed_at"),
  },
  (t) => [
    uniqueIndex("jobs_jobs_idempotency_key_uidx")
      .on(t.idempotencyKey)
      .where(sql`${t.idempotencyKey} is not null`),
    // Claim scan: due pending jobs in run_at order.
    index("jobs_jobs_pending_run_at_idx")
      .on(t.status, t.runAt)
      .where(sql`${t.status} = 'pending'`),
    // Lease reaper scan.
    index("jobs_jobs_lease_expires_at_idx")
      .on(t.leaseExpiresAt)
      .where(sql`${t.status} = 'running'`),
    check("jobs_jobs_payload_version_check", sql`${t.payloadVersion} >= 1`),
    check("jobs_jobs_attempts_check", sql`${t.attempts} >= 0`),
    check("jobs_jobs_max_attempts_check", sql`${t.maxAttempts} >= 1`),
    check("jobs_jobs_fencing_token_check", sql`${t.fencingToken} >= 0`),
  ],
)
