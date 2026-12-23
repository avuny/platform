import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

/**
 * Issue #35, #36 integration audit (comment 7962058609): hosts key dark
 * mode two ways — the board toggles a `.dark` class, erp/web sets
 * `[data-theme="dark"]` as its single source. theme.css must accept
 * both or host `dark:` utilities silently break on import. Fonts are
 * host-owned (Khaled digit/font/brand ruling still open): theme.css
 * names no font family, the host supplies `--font-app`; the board is
 * the first host and carries the proposed-default stack in board.css.
 */
const theme = readFileSync(
  join(process.cwd(), "src/styles/theme.css"),
  "utf8"
)
const board = readFileSync(
  join(process.cwd(), ".storybook/board.css"),
  "utf8"
)

describe("theme.css host contract", () => {
  it("dark variant accepts .dark class and [data-theme=dark] hosts", () => {
    const variant = theme.match(/@custom-variant dark \((.+)\);/)?.[1]
    expect(variant).toContain(".dark *")
    expect(variant).toContain('[data-theme="dark"] *')
  })

  it("names no font family; host supplies --font-app", () => {
    expect(theme).not.toMatch(/Geist|Noto Sans/)
    expect(theme).toMatch(/--font-sans:\s*var\(\s*--font-app,/)
  })

  it("board host carries the proposed-default font stack", () => {
    expect(board).toMatch(
      /--font-app:\s*"Geist Variable", "Noto Sans Arabic Variable"/
    )
  })
})
