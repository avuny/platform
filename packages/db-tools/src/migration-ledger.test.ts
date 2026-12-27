import { createHash } from "node:crypto"
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

import {
  compareLedger,
  formatReport,
  parseApplied,
  readJournal,
  runMigrationLedgerCli,
} from "./migration-ledger.js"

// Ported from books scripts/check-migration-ledger.test.mjs (#49):
// node:test assertions become vitest, cases unchanged. The readJournal
// and CLI cases at the end are new — books had no test for either, and
// the CLI's required --journal-dir is a platform divergence.
//
// A fixture journal and ledger, never production (#1778). Hashes are
// stand-ins for the sha256 of each SQL file; `when`/`createdAt` pair the
// way drizzle records them.
const journal = [
  { tag: "0000_first", when: 1000, hash: "hash-first" },
  { tag: "0001_second", when: 2000, hash: "hash-second" },
  { tag: "0002_third", when: 3000, hash: "hash-third" },
]
const appliedAll = [
  { hash: "hash-first", createdAt: 1000 },
  { hash: "hash-second", createdAt: 2000 },
  { hash: "hash-third", createdAt: 3000 },
]

describe("compareLedger — membership, not count (#1778)", () => {
  it("passes when the applied set is the journal set", () => {
    const result = compareLedger({ journal, applied: appliedAll })
    expect(result.ok).toBe(true)
    expect(result.missing).toEqual([])
    expect(result.extra).toEqual([])
  })

  it("fails on an extra applied row and names it by hash and timestamp", () => {
    const applied = [...appliedAll, { hash: "hash-rogue", createdAt: 4000 }]
    const result = compareLedger({ journal, applied })
    expect(result.ok).toBe(false)
    expect(result.missing).toEqual([])
    expect(result.extra).toEqual([{ hash: "hash-rogue", createdAt: 4000, tagAtSameWhen: null }])
    const report = formatReport(result, { journalCount: journal.length, appliedCount: applied.length })
    expect(report).toContain("extra: applied hash hash-rogue (created_at 4000)")
  })

  it("fails on a missing tag and names the tag", () => {
    const applied = appliedAll.filter((row) => row.hash !== "hash-second")
    const result = compareLedger({ journal, applied })
    expect(result.ok).toBe(false)
    expect(result.missing).toEqual([{ tag: "0001_second", when: 2000, hash: "hash-second" }])
    expect(result.extra).toEqual([])
    const report = formatReport(result, { journalCount: journal.length, appliedCount: applied.length })
    expect(report).toContain("missing: 0001_second")
  })

  it("passes when membership matches even though the counts disagree", () => {
    // A duplicate applied row: the old count check read this as a
    // mismatch (or, with `-lt`, as fine for the wrong reason). The set
    // is the journal's set, so it passes, with the duplicate reported.
    const applied = [...appliedAll, { hash: "hash-second", createdAt: 2000 }]
    const result = compareLedger({ journal, applied })
    expect(result.ok).toBe(true)
    expect(result.duplicates).toEqual([{ hash: "hash-second", count: 2 }])
  })

  it("fails a swapped membership at equal count and equal newest timestamp", () => {
    // The case the old guard could not see: same number of rows, same
    // maximum created_at, different migrations.
    const applied = [
      { hash: "hash-first", createdAt: 1000 },
      { hash: "hash-other", createdAt: 2000 },
      { hash: "hash-third", createdAt: 3000 },
    ]
    const result = compareLedger({ journal, applied })
    expect(result.ok).toBe(false)
    expect(result.missing.map((entry) => entry.tag)).toEqual(["0001_second"])
    expect(result.extra).toEqual([{ hash: "hash-other", createdAt: 2000, tagAtSameWhen: "0001_second" }])
  })

  it("names the journal tag an extra row shares a timestamp with", () => {
    // Edited or renumbered after applying: the row's created_at is the
    // entry's when, but the bytes — and so the hash — moved.
    const applied = [...appliedAll, { hash: "hash-second-before-edit", createdAt: 2000 }]
    const result = compareLedger({ journal, applied })
    expect(result.ok).toBe(false)
    expect(result.extra[0]?.tagAtSameWhen).toBe("0001_second")
    const report = formatReport(result, { journalCount: journal.length, appliedCount: applied.length })
    expect(report).toContain("same journal timestamp as 0001_second")
  })
})

describe("parseApplied", () => {
  it("reads hash<TAB>created_at lines and ignores blank lines", () => {
    expect(parseApplied("hash-first\t1000\n\nhash-second\t2000\n")).toEqual([
      { hash: "hash-first", createdAt: 1000 },
      { hash: "hash-second", createdAt: 2000 },
    ])
  })

  it("refuses a row it cannot read instead of guessing", () => {
    expect(() => parseApplied("hash-first\n")).toThrow(/cannot read applied row/)
    expect(() => parseApplied("hash-first\tnot-a-time\n")).toThrow(/cannot read applied row/)
  })
})

describe("readJournal + CLI (#49)", () => {
  const makeJournalDir = () => {
    const dir = mkdtempSync(join(tmpdir(), "db-tools-journal-"))
    mkdirSync(join(dir, "meta"))
    writeFileSync(
      join(dir, "meta", "_journal.json"),
      JSON.stringify({ entries: [{ tag: "0000_first", when: 1000 }] })
    )
    writeFileSync(join(dir, "0000_first.sql"), "create table t (id int);\n")
    return dir
  }
  const hashOf = (sql: string) => createHash("sha256").update(sql).digest("hex")

  it("hashes each journal entry's SQL file", () => {
    const dir = makeJournalDir()
    expect(readJournal(dir)).toEqual([
      { tag: "0000_first", when: 1000, hash: hashOf("create table t (id int);\n") },
    ])
  })

  it("exits 2 without --journal-dir: there is no platform default", () => {
    const errors: string[] = []
    const code = runMigrationLedgerCli(["--applied", "applied.tsv"], {
      log: () => undefined,
      error: (line) => errors.push(line),
    })
    expect(code).toBe(2)
    expect(errors[0]).toContain("--journal-dir <dir>")
  })

  it("exits 0 on membership match and 1 on mismatch", () => {
    const dir = makeJournalDir()
    const appliedPath = join(dir, "applied.tsv")
    const logs: string[] = []
    const io = { log: (line: string) => logs.push(line), error: () => undefined }

    writeFileSync(appliedPath, `${hashOf("create table t (id int);\n")}\t1000\n`)
    expect(runMigrationLedgerCli(["--applied", appliedPath, "--journal-dir", dir], io)).toBe(0)
    expect(logs.at(-1)).toContain("migration ledger membership matches the journal")

    writeFileSync(appliedPath, "hash-rogue\t1000\n")
    expect(runMigrationLedgerCli(["--applied", appliedPath, "--journal-dir", dir], io)).toBe(1)
    expect(logs.at(-1)).toContain("does not match the journal by membership")
  })
})
