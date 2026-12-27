import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { join } from "node:path"

/**
 * The deploy ledger guard, by membership rather than by quantity (books
 * #1778; migrated to platform as reusable db tooling, #49).
 *
 * Books `deploy.yml` used to verify the migration ledger with the newest
 * journal timestamp and the row count, both compared with `-lt`. A ledger
 * that matched in number but differed in membership passed, and an extra
 * row — a migration applied that the journal does not carry, the shape of
 * the 3 December finding — passed silently. This compares the sets: the
 * hash drizzle records for each journal entry (sha256 of its SQL file)
 * against the hashes in `drizzle.__drizzle_migrations`. Every journal
 * entry must be applied, and every applied row must be a journal entry.
 *
 * The ledger carries no tag, only `hash` and `created_at` (the journal
 * `when` of the entry that produced the row). So a missing entry is named
 * by its tag, and an extra row is named by hash and `created_at`, plus
 * the journal tag sharing that `when` when one exists — the edited or
 * renumbered shape, where the row and the entry are the same migration
 * under different bytes.
 *
 * Membership is a set comparison, not a count: a duplicate applied row of
 * a journal hash does not fail the guard (it is reported as a warning),
 * because the schema it produced is the journal's schema.
 *
 * This module is Node-only (filesystem) and is exported as the
 * `@avuny/db-tools/migration-ledger` subpath, never from the package
 * root, so the client bundle stays Worker-safe. The CLI entry is
 * `check-migration-ledger` (see `check-migration-ledger.ts`).
 *
 * Platform divergence from books (#49): `--journal-dir` is required.
 * Books defaulted it to `packages/db/drizzle`; platform has one drizzle
 * directory per product db package, so there is no correct default.
 */

export type JournalEntry = { tag: string; when: number; hash: string }
export type AppliedRow = { hash: string; createdAt: number }

export type LedgerComparison = {
  ok: boolean
  missing: JournalEntry[]
  extra: { hash: string; createdAt: number; tagAtSameWhen: string | null }[]
  duplicates: { hash: string; count: number }[]
}

/**
 * Compares the journal set against the applied set.
 *
 * `journal` is `[{ tag, when, hash }]`, `applied` is
 * `[{ hash, createdAt }]`. Returns the journal entries with no applied
 * row (`missing`, by tag), the applied rows no journal entry explains
 * (`extra`, each with the journal tag sharing its `createdAt` when one
 * exists), and applied hashes recorded more than once (`duplicates`).
 * `ok` is membership equality; duplicates alone do not break it.
 */
export function compareLedger({
  journal,
  applied,
}: {
  journal: JournalEntry[]
  applied: AppliedRow[]
}): LedgerComparison {
  const appliedHashes = new Set(applied.map((row) => row.hash))
  const journalHashes = new Set(journal.map((entry) => entry.hash))
  const tagByWhen = new Map(journal.map((entry) => [entry.when, entry.tag]))

  const missing = journal
    .filter((entry) => !appliedHashes.has(entry.hash))
    .map((entry) => ({ tag: entry.tag, when: entry.when, hash: entry.hash }))

  const extra = applied
    .filter((row) => !journalHashes.has(row.hash))
    .map((row) => ({
      hash: row.hash,
      createdAt: row.createdAt,
      // A row whose timestamp is a journal entry's `when` but whose hash
      // is not that entry's hash is that migration edited or renumbered
      // after it was applied; name the tag so the row can be found.
      tagAtSameWhen: tagByWhen.get(row.createdAt) ?? null,
    }))

  const counts = new Map<string, number>()
  for (const row of applied) counts.set(row.hash, (counts.get(row.hash) ?? 0) + 1)
  const duplicates = [...counts.entries()]
    .filter(([, count]) => count > 1)
    .map(([hash, count]) => ({ hash, count }))

  return { ok: missing.length === 0 && extra.length === 0, missing, extra, duplicates }
}

/** The journal as `[{ tag, when, hash }]`, hashing each entry's SQL file. */
export function readJournal(dir: string): JournalEntry[] {
  const journal = JSON.parse(readFileSync(join(dir, "meta", "_journal.json"), "utf8")) as {
    entries: { tag: string; when: number }[]
  }
  return journal.entries.map((entry) => ({
    tag: entry.tag,
    when: entry.when,
    hash: createHash("sha256").update(readFileSync(join(dir, `${entry.tag}.sql`))).digest("hex"),
  }))
}

/** Applied rows from `hash<TAB>created_at` lines; blank lines are ignored. */
export function parseApplied(text: string): AppliedRow[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [hash, createdAt] = line.split("\t")
      if (!hash || createdAt === undefined || !/^\d+$/.test(createdAt.trim())) {
        throw new Error(`cannot read applied row "${line}" — expected hash<TAB>created_at`)
      }
      return { hash: hash.trim(), createdAt: Number(createdAt) }
    })
}

export function formatReport(
  { ok, missing, extra, duplicates }: LedgerComparison,
  { journalCount, appliedCount }: { journalCount: number; appliedCount: number }
): string {
  const lines = [`migrations in journal: ${journalCount}, applied rows: ${appliedCount}`]
  for (const entry of missing) {
    lines.push(`  missing: ${entry.tag} (when ${entry.when}, hash ${entry.hash}) is in the journal but not applied`)
  }
  for (const row of extra) {
    const named = row.tagAtSameWhen
      ? ` — same journal timestamp as ${row.tagAtSameWhen}, whose hash differs (edited or renumbered after applying?)`
      : " — no journal entry carries that timestamp"
    lines.push(`  extra: applied hash ${row.hash} (created_at ${row.createdAt}) is not in the journal${named}`)
  }
  for (const dup of duplicates) {
    lines.push(`  warning: applied hash ${dup.hash} is recorded ${dup.count} times; membership still matches`)
  }
  lines.push(
    ok
      ? "migration ledger membership matches the journal"
      : "::error::The migration ledger does not match the journal by membership. Not deploying."
  )
  return lines.join("\n")
}

/**
 * CLI body, separated from the bin entry so tests can drive it without a
 * built `dist/`. Returns the process exit code: 2 on usage error, 1 on
 * membership mismatch, 0 on match (books semantics unchanged).
 *
 * Usage: check-migration-ledger --applied <file> --journal-dir <dir>
 *   <file> holds one applied row per line, `hash<TAB>created_at`, as
 *   `psql -tA -F $'\t' -c 'select hash, created_at from
 *   drizzle.__drizzle_migrations'` prints it. `--journal-dir` is the
 *   product db package's drizzle directory (required, no default).
 */
export function runMigrationLedgerCli(
  args: string[],
  io: { log: (line: string) => void; error: (line: string) => void } = console
): number {
  const valueOf = (flag: string): string | null => {
    const at = args.indexOf(flag)
    return at === -1 ? null : (args[at + 1] ?? null)
  }
  const appliedPath = valueOf("--applied")
  const journalDir = valueOf("--journal-dir")
  if (!appliedPath || !journalDir) {
    io.error("usage: check-migration-ledger --applied <file> --journal-dir <dir>")
    return 2
  }
  const journal = readJournal(journalDir)
  const applied = parseApplied(readFileSync(appliedPath, "utf8"))
  const result = compareLedger({ journal, applied })
  io.log(formatReport(result, { journalCount: journal.length, appliedCount: applied.length }))
  return result.ok ? 0 : 1
}
