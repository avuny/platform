import type { SqlExecutor } from "./port.js"

/**
 * Retention purge for the tables this package owns (#140 decision 13,
 * slice 11C). One config constant per number; changing a number is a
 * config PR, not a code hunt.
 *
 * Audit rows are never purged by any job in #140 (amendment A3):
 * there is no audit table, schedule, constant or flag in this file,
 * and the purge statements below name only `jobs_jobs` and
 * `jobs_outbox_events`. Tombstone/OTP/throttle purge belongs to the
 * auth package's own handler (its tables, its retention argument);
 * this universal package does not import auth. `jobs_attempts`
 * (90-day retention) lands with its own slice and joins this purge
 * then; nothing here pre-declares it.
 *
 * Boundary rule: a row exactly at the cutoff is kept; only rows
 * strictly older than the cutoff are deleted.
 */

export const RETENTION = {
  /** Succeeded `jobs_jobs`: 30 days from completion. */
  succeededJobsDays: 30,
  /** Dead jobs: kept until replayed or 1 year from last update. */
  deadJobsDays: 365,
  /** Published `jobs_outbox_events`: 30 days from publication. */
  publishedOutboxDays: 30,
} as const

export interface PurgeResult {
  succeededJobsDeleted: number
  deadJobsDeleted: number
  publishedOutboxDeleted: number
}

const DAY_MS = 24 * 60 * 60_000

export function retentionCutoff(now: Date, days: number): Date {
  return new Date(now.getTime() - days * DAY_MS)
}

export interface JobsPurge {
  purgeOnce(now?: Date): Promise<PurgeResult>
}

export function createPostgresJobsPurge(executor: SqlExecutor): JobsPurge {
  async function deleteOlder(
    sql: string,
    cutoff: Date,
  ): Promise<number> {
    const { rows } = await executor.query<{ id: string }>(sql, [cutoff])
    return rows.length
  }
  return {
    async purgeOnce(now = new Date()) {
      const succeededJobsDeleted = await deleteOlder(
        `delete from jobs_jobs
          where status = 'succeeded' and completed_at < $1
          returning id`,
        retentionCutoff(now, RETENTION.succeededJobsDays),
      )
      const deadJobsDeleted = await deleteOlder(
        `delete from jobs_jobs
          where status = 'dead' and updated_at < $1
          returning id`,
        retentionCutoff(now, RETENTION.deadJobsDays),
      )
      const publishedOutboxDeleted = await deleteOlder(
        `delete from jobs_outbox_events
          where status = 'published' and published_at < $1
          returning id`,
        retentionCutoff(now, RETENTION.publishedOutboxDays),
      )
      return {
        succeededJobsDeleted,
        deadJobsDeleted,
        publishedOutboxDeleted,
      }
    },
  }
}
