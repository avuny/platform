import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

/**
 * Issue #182: MIGRATION.md is the migration record for this package and
 * went stale after #35 closed (it kept claiming captures, boundary
 * presets and exact-head review were "still owed"). This guard fails if
 * those stale owed-claims return, or if the inventory line the record
 * states drifts from the actual src tree — cure the record in the same
 * PR that changes the inventory.
 */
const record = readFileSync(join(process.cwd(), "MIGRATION.md"), "utf8")

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? walk(join(dir, entry.name))
      : [join(dir, entry.name)]
  )
}

describe("MIGRATION.md record", () => {
  it("carries no stale still-owed claims from the #35 era", () => {
    expect(record).not.toContain("Still owed on #35")
    expect(record).not.toContain("still owed")
    expect(record).not.toContain("no headless browser")
  })

  it("states an inventory that matches the src tree", () => {
    const files = walk(join(process.cwd(), "src"))
    const tests = files.filter((f) => f.includes(".test.")).length
    const stories = files.filter((f) => f.includes(".stories.")).length
    expect(record).toContain(
      `Inventory (guarded by src/migration-record.test.ts): ` +
        `${files.length} src files, ${tests} test files, ` +
        `${stories} story files.`
    )
  })
})
