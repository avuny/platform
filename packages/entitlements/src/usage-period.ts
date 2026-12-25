/**
 * Usage-counter period key, migrated from books
 * `packages/entitlements/src/usage.ts` at `a5915c8f` (prep report
 * section 9, slice 3). Only the pure period half migrates here:
 * consume/release/read counters are the persistence shell, gated on
 * table homes. Usage counters count limits over time or in total
 * (D8): issued documents per month and stored bytes.
 */

/** Period key for monthly counters, `YYYY-MM` in the organization's timezone. */
export function monthPeriod(now: Date, timeZone = "UTC"): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
  }).formatToParts(now)
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? ""
  return `${get("year")}-${get("month")}`
}
