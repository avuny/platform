import { describe, expect, it } from "vitest"
import { applyBoardGlobals } from "./board-globals"

// Guard for issue #398: portal overlays (Dialog, Sheet, AlertDialog)
// render into document.body, outside any decorator wrapper. Dark must
// therefore live on document.documentElement — the books host way
// (apps/landing ThemeProvider toggles `dark` on the root element) —
// or portal surfaces resolve the light :root tokens in dark mode.
describe("applyBoardGlobals", () => {
  it("applies dark, lang and dir at the document root for portals", () => {
    const doc = document.implementation.createHTMLDocument("board")
    const portalHost = doc.createElement("div")
    doc.body.append(portalHost)

    applyBoardGlobals(doc, { dark: true, locale: "ar" })

    expect(doc.documentElement.classList.contains("dark")).toBe(true)
    expect(doc.documentElement.lang).toBe("ar")
    expect(doc.documentElement.dir).toBe("rtl")
    // A portal appended to body is inside the dark scope.
    expect(portalHost.closest(".dark")).toBe(doc.documentElement)
  })

  it("removes dark and restores ltr for light English", () => {
    const doc = document.implementation.createHTMLDocument("board")
    applyBoardGlobals(doc, { dark: true, locale: "ar" })

    applyBoardGlobals(doc, { dark: false, locale: "en" })

    expect(doc.documentElement.classList.contains("dark")).toBe(false)
    expect(doc.documentElement.lang).toBe("en")
    expect(doc.documentElement.dir).toBe("ltr")
  })
})
