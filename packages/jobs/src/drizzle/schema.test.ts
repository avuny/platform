import { describe, expect, it } from "vitest"
import { getTableConfig } from "drizzle-orm/pg-core"
import { jobStatusEnum, jobs, outboxEventStatusEnum, outboxEvents } from "./schema.js"

// Schema shape per #140 decision 2. The DDL itself is proven by the
// integration suite creating the table on real Postgres; this pins
// the drizzle declaration so a column rename cannot drift silently.
describe("jobs_jobs schema", () => {
  it("has the decision-2 table, status enum and columns", () => {
    const config = getTableConfig(jobs)
    expect(config.name).toBe("jobs_jobs")
    expect(jobStatusEnum.enumValues).toEqual(["pending", "running", "succeeded", "dead"])
    expect(config.columns.map((c) => c.name).sort()).toEqual(
      [
        "attempts", "completed_at", "created_at", "fencing_token", "id",
        "idempotency_key", "last_error", "lease_expires_at", "lease_owner",
        "max_attempts", "payload", "payload_version", "run_at", "status",
        "type", "updated_at",
      ].sort(),
    )
  })

  it("carries the idempotency unique and the claim/lease indexes", () => {
    const config = getTableConfig(jobs)
    const indexNames = config.indexes.map((i) => i.config.name)
    expect(indexNames).toContain("jobs_jobs_idempotency_key_uidx")
    expect(indexNames).toContain("jobs_jobs_pending_run_at_idx")
    expect(indexNames).toContain("jobs_jobs_lease_expires_at_idx")
  })
})

describe("jobs_outbox_events schema", () => {
  it("has the decision-2/9 table, status enum and columns", () => {
    const config = getTableConfig(outboxEvents)
    expect(config.name).toBe("jobs_outbox_events")
    expect(outboxEventStatusEnum.enumValues).toEqual(["pending", "published", "dead"])
    expect(config.columns.map((c) => c.name).sort()).toEqual(
      [
        "aggregate_id", "aggregate_type", "attempts", "created_at",
        "event_type", "id", "idempotency_key", "last_error",
        "next_attempt_at", "payload", "published_at", "status",
      ].sort(),
    )
    const idempotencyKey = config.columns.find((c) => c.name === "idempotency_key")
    expect(idempotencyKey?.notNull).toBe(true)
  })

  it("carries the idempotency unique and the unpublished partial index", () => {
    const config = getTableConfig(outboxEvents)
    const indexNames = config.indexes.map((i) => i.config.name)
    expect(indexNames).toContain("jobs_outbox_events_idempotency_key_uidx")
    expect(indexNames).toContain("jobs_outbox_events_unpublished_idx")
  })
})
